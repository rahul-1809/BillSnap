import { and, eq } from "drizzle-orm";
import type {
  AiStatus,
  AuditAction,
  ExpenseStatus,
  UserRole,
} from "@/db/schema";
import { categories, expenseAuditLogs, expenses, users } from "@/db/schema";
import type { SessionUser } from "@/lib/auth-helpers";
import {
  BILL_FILE_KEY_REGEX,
  approveSchema,
  isValidCalendarDate,
  normalizeCategoryKey,
  reasonSchema,
} from "@/lib/expense-schemas";
import { validateBillFile } from "@/lib/upload-validation";
import type { db } from "@/db";

export type ExpenseTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface ExpenseRecord {
  id: string;
  submittedById: string;
  reviewedById: string | null;
  deletedById: string | null;
  status: ExpenseStatus;
  hasBill: boolean;
  noBillReason: string | null;
  billDate: string | null;
  vendorName: string | null;
  amountPaise: number | null;
  category: string;
  notes: string;
  aiStatus: AiStatus;
  aiBillDate: string | null;
  aiVendorName: string | null;
  aiAmountPaise: number | null;
  aiSuggestedCategories: string[] | null;
  aiError: string | null;
  fileKey: string | null;
  fileName: string | null;
  fileMimeType: string | null;
  fileSizeBytes: number | null;
  decisionReason: string | null;
  submittedAt: Date;
  reviewedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ExpenseWithSubmitter {
  expense: ExpenseRecord;
  submittedByRole: UserRole;
}

export type ExpenseErrorCode = "CONFLICT" | "FORBIDDEN" | "INVALID" | "NOT_FOUND";

export type ExpenseResult<T = ExpenseRecord> =
  | { ok: true; expense: T }
  | { ok: false; code: ExpenseErrorCode; message: string };

export type ReviewAction = "APPROVE" | "SEND_BACK" | "REJECT";

export interface ReviewFields {
  billDate?: string;
  vendorName?: string | null;
  amountPaise?: number;
  category?: string;
  notes?: string;
}

export interface ReviewExpenseParams {
  expenseId: string;
  actor: SessionUser;
  action: ReviewAction;
  fields?: ReviewFields;
  reason?: string;
}

export interface ResubmitFileInput {
  fileKey: string;
  fileName: string;
  fileMimeType: string;
  fileSizeBytes: number;
}

export interface ResubmitAiInput {
  aiStatus?: AiStatus;
  aiBillDate?: string | null;
  aiVendorName?: string | null;
  aiAmountPaise?: number | null;
  aiSuggestedCategories?: string[];
  aiError?: string | null;
}

export interface ResubmitExpenseParams {
  expenseId: string;
  actor: SessionUser;
  fields: {
    billDate?: string | null;
    vendorName?: string | null;
    amountPaise?: number | null;
    category: string;
    notes?: string;
    noBillReason?: string | null;
  };
  file?: ResubmitFileInput | null;
  ai?: ResubmitAiInput | null;
}

export interface SoftDeleteExpenseParams {
  expenseId: string;
  actor: SessionUser;
  reason: string;
}

export interface ExpenseStore {
  findExpenseWithSubmitter(expenseId: string): Promise<ExpenseWithSubmitter | null>;
  findUserNameById(userId: string): Promise<string | null>;
  updateIfStatus(
    expenseId: string,
    expectedStatus: ExpenseStatus,
    patch: Partial<ExpenseRecord>,
    requiredSubmittedById?: string
  ): Promise<ExpenseRecord | null>;
  promoteCategory(name: string): Promise<void>;
  insertAuditLog(entry: {
    expenseId: string;
    actorId: string;
    action: AuditAction;
    changes: Record<string, unknown>;
    reason: string | null;
  }): Promise<void>;
}

export function createDrizzleExpenseStore(tx: ExpenseTx): ExpenseStore {
  return {
    async findExpenseWithSubmitter(expenseId) {
      const [row] = await tx
        .select({
          expense: expenses,
          submittedByRole: users.role,
        })
        .from(expenses)
        .innerJoin(users, eq(expenses.submittedById, users.id))
        .where(eq(expenses.id, expenseId))
        .limit(1);
      if (!row) return null;
      return {
        expense: row.expense,
        submittedByRole: row.submittedByRole,
      };
    },

    async findUserNameById(userId) {
      const [row] = await tx
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      return row?.name ?? null;
    },

    async updateIfStatus(
      expenseId,
      expectedStatus,
      patch,
      requiredSubmittedById
    ) {
      const conditions = [
        eq(expenses.id, expenseId),
        eq(expenses.status, expectedStatus),
      ];
      if (requiredSubmittedById) {
        conditions.push(eq(expenses.submittedById, requiredSubmittedById));
      }

      const [updated] = await tx
        .update(expenses)
        .set(patch)
        .where(and(...conditions))
        .returning();

      return updated ?? null;
    },

    async promoteCategory(name) {
      const trimmed = name.trim();
      const normalizedKey = normalizeCategoryKey(trimmed);
      if (!normalizedKey) return;

      await tx
        .insert(categories)
        .values({
          name: trimmed,
          normalizedKey,
          isDefault: false,
        })
        .onConflictDoNothing({ target: categories.normalizedKey });
    },

    async insertAuditLog(entry) {
      await tx.insert(expenseAuditLogs).values({
        expenseId: entry.expenseId,
        actorId: entry.actorId,
        action: entry.action,
        changes: entry.changes,
        reason: entry.reason,
      });
    },
  };
}

function addDiff(
  changes: Record<string, unknown>,
  key: string,
  before: unknown,
  after: unknown
) {
  if (before !== after) {
    changes[key] = { before, after };
  }
}

export async function reviewExpenseWithStore(
  store: ExpenseStore,
  params: ReviewExpenseParams
): Promise<ExpenseResult> {
  const { expenseId, actor, action, fields, reason } = params;

  if (actor.role === "DIRECTOR") {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "Directors cannot review expenses.",
    };
  }

  const found = await store.findExpenseWithSubmitter(expenseId);
  if (!found) {
    return {
      ok: false,
      code: "NOT_FOUND",
      message: "Expense not found.",
    };
  }

  const { expense: current, submittedByRole } = found;

  if (actor.role === "ASSISTANT" && submittedByRole !== "DIRECTOR") {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "Assistants can only review bills submitted by the Director.",
    };
  }

  // Validate action-specific inputs BEFORE performing the atomic update
  let validatedApprove: {
    billDate: string;
    vendorName: string | null;
    amountPaise: number;
    category: string;
    notes?: string;
  } | null = null;
  let validatedReason: string | null = null;

  if (action === "APPROVE") {
    const parsed = approveSchema.safeParse({
      billDate: fields?.billDate ?? current.billDate ?? "",
      vendorName:
        fields?.vendorName !== undefined
          ? fields.vendorName
          : current.vendorName,
      amountPaise: fields?.amountPaise ?? current.amountPaise,
      category: fields?.category ?? current.category,
      notes: fields?.notes !== undefined ? fields.notes : current.notes,
    });

    if (!parsed.success) {
      return {
        ok: false,
        code: "INVALID",
        message:
          parsed.error.issues[0]?.message ??
          "Please provide a valid bill date, amount, and category before approving.",
      };
    }

    validatedApprove = parsed.data;
  } else {
    const parsed = reasonSchema.safeParse({ reason: reason ?? "" });
    if (!parsed.success) {
      return {
        ok: false,
        code: "INVALID",
        message:
          action === "SEND_BACK"
            ? "Please explain why this bill is being sent back."
            : "Please provide a reason for rejecting this bill.",
      };
    }
    validatedReason = parsed.data.reason;
  }

  const now = new Date();
  const nextStatus: ExpenseStatus =
    action === "APPROVE"
      ? "APPROVED"
      : action === "SEND_BACK"
        ? "SENT_BACK"
        : "REJECTED";
  const auditAction: AuditAction =
    action === "APPROVE"
      ? "APPROVED"
      : action === "SEND_BACK"
        ? "SENT_BACK"
        : "REJECTED";

  const patch: Partial<ExpenseRecord> = {
    status: nextStatus,
    reviewedById: actor.id,
    reviewedAt: now,
    updatedAt: now,
    decisionReason: action === "APPROVE" ? null : validatedReason,
  };

  if (validatedApprove) {
    patch.billDate = validatedApprove.billDate;
    patch.vendorName = validatedApprove.vendorName;
    patch.amountPaise = validatedApprove.amountPaise;
    patch.category = validatedApprove.category.trim();
    if (validatedApprove.notes !== undefined) {
      patch.notes = validatedApprove.notes;
    }
  }

  // Atomic first-reviewer-wins conditional update
  const updated = await store.updateIfStatus(expenseId, "PENDING", patch);

  if (!updated) {
    const latest = await store.findExpenseWithSubmitter(expenseId);
    if (!latest) {
      return {
        ok: false,
        code: "NOT_FOUND",
        message: "Expense not found.",
      };
    }
    const reviewerId =
      latest.expense.status === "DELETED"
        ? latest.expense.deletedById
        : latest.expense.reviewedById;
    const reviewerName = reviewerId
      ? await store.findUserNameById(reviewerId)
      : null;

    return {
      ok: false,
      code: "CONFLICT",
      message: reviewerName
        ? `Already handled by ${reviewerName}`
        : "Already handled by another reviewer",
    };
  }

  if (action === "APPROVE" && validatedApprove) {
    await store.promoteCategory(validatedApprove.category);
  }

  const changes: Record<string, unknown> = {
    status: { before: current.status, after: nextStatus },
  };
  if (validatedApprove) {
    addDiff(changes, "billDate", current.billDate, updated.billDate);
    addDiff(changes, "vendorName", current.vendorName, updated.vendorName);
    addDiff(changes, "amountPaise", current.amountPaise, updated.amountPaise);
    addDiff(changes, "category", current.category, updated.category);
    addDiff(changes, "notes", current.notes, updated.notes);
  }

  await store.insertAuditLog({
    expenseId,
    actorId: actor.id,
    action: auditAction,
    changes,
    reason: validatedReason,
  });

  return { ok: true, expense: updated };
}

export async function resubmitExpenseWithStore(
  store: ExpenseStore,
  params: ResubmitExpenseParams
): Promise<ExpenseResult> {
  const { expenseId, actor, fields, file, ai } = params;

  const found = await store.findExpenseWithSubmitter(expenseId);
  if (!found) {
    return { ok: false, code: "NOT_FOUND", message: "Expense not found." };
  }

  const current = found.expense;

  if (current.submittedById !== actor.id) {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "Only the original submitter can resubmit this bill.",
    };
  }

  if (current.status !== "SENT_BACK") {
    return {
      ok: false,
      code: "CONFLICT",
      message: "Only sent-back bills can be resubmitted.",
    };
  }

  const category = fields.category?.trim() ?? "";
  if (!category || category.length > 80) {
    return {
      ok: false,
      code: "INVALID",
      message: "Please select or enter a valid category.",
    };
  }

  if (file) {
    if (
      !BILL_FILE_KEY_REGEX.test(file.fileKey) ||
      !file.fileKey.startsWith(`bills/${actor.id}/`)
    ) {
      return {
        ok: false,
        code: "FORBIDDEN",
        message: "Invalid uploaded bill reference for this account.",
      };
    }
    const fileValidation = validateBillFile({
      name: file.fileName,
      mimeType: file.fileMimeType,
      sizeBytes: file.fileSizeBytes,
    });
    if (!fileValidation.ok) {
      return {
        ok: false,
        code: "INVALID",
        message: fileValidation.error,
      };
    }

    const keyExtension = file.fileKey.slice(file.fileKey.lastIndexOf(".")).toLowerCase();
    const keyValidation = validateBillFile({
      name: `bill${keyExtension}`,
      mimeType: file.fileMimeType,
      sizeBytes: file.fileSizeBytes,
    });
    if (!keyValidation.ok) {
      return {
        ok: false,
        code: "INVALID",
        message: "Uploaded bill file type does not match its reference.",
      };
    }
  }

  if (ai?.aiBillDate && !isValidCalendarDate(ai.aiBillDate)) {
    return {
      ok: false,
      code: "INVALID",
      message: "Enter a valid calendar date (YYYY-MM-DD).",
    };
  }

  // Validate required fields for staff or no-bill Director resubmissions
  const isDirectorWithBill = actor.role === "DIRECTOR" && current.hasBill;
  if (!isDirectorWithBill) {
    if (fields.amountPaise !== undefined && fields.amountPaise !== null) {
      if (!Number.isInteger(fields.amountPaise) || fields.amountPaise <= 0) {
        return {
          ok: false,
          code: "INVALID",
          message: "Amount must be greater than ₹0.00.",
        };
      }
    } else if (actor.role !== "DIRECTOR" || !current.hasBill) {
      return {
        ok: false,
        code: "INVALID",
        message: "Amount must be greater than ₹0.00.",
      };
    }

    if (actor.role !== "DIRECTOR") {
      if (!fields.billDate || !isValidCalendarDate(fields.billDate)) {
        return {
          ok: false,
          code: "INVALID",
          message: "Please choose a valid bill date.",
        };
      }
      if (!current.hasBill && !file && !fields.noBillReason?.trim()) {
        return {
          ok: false,
          code: "INVALID",
          message: "Please explain why there is no bill.",
        };
      }
    }
  }

  const now = new Date();
  const patch: Partial<ExpenseRecord> = {
    status: "PENDING",
    category,
    notes: fields.notes?.trim() ?? current.notes,
    decisionReason: null,
    submittedAt: now,
    updatedAt: now,
  };

  if (!isDirectorWithBill) {
    if (fields.amountPaise !== undefined && fields.amountPaise !== null) {
      patch.amountPaise = fields.amountPaise;
    }
    if (actor.role !== "DIRECTOR") {
      patch.billDate = fields.billDate ?? current.billDate;
      patch.vendorName =
        fields.vendorName !== undefined
          ? fields.vendorName?.trim() || null
          : current.vendorName;
      if (!current.hasBill && fields.noBillReason !== undefined) {
        patch.noBillReason = fields.noBillReason?.trim() || null;
      }
    }
  } else if (file && ai) {
    // Director replaced bill photo -> store fresh hidden AI extraction fields
    patch.billDate = ai.aiBillDate ?? null;
    patch.vendorName = ai.aiVendorName ?? null;
    patch.amountPaise = ai.aiAmountPaise ?? null;
  }

  if (file) {
    patch.hasBill = true;
    patch.fileKey = file.fileKey;
    patch.fileName = file.fileName.trim();
    patch.fileMimeType = file.fileMimeType;
    patch.fileSizeBytes = file.fileSizeBytes;
  }

  if (ai) {
    patch.aiStatus = ai.aiStatus ?? "SKIPPED";
    patch.aiBillDate = ai.aiBillDate ?? null;
    patch.aiVendorName = ai.aiVendorName ?? null;
    patch.aiAmountPaise = ai.aiAmountPaise ?? null;
    patch.aiSuggestedCategories = ai.aiSuggestedCategories ?? [];
    patch.aiError = ai.aiError ?? null;
  }

  const updated = await store.updateIfStatus(
    expenseId,
    "SENT_BACK",
    patch,
    actor.id
  );

  if (!updated) {
    return {
      ok: false,
      code: "CONFLICT",
      message: "This bill can no longer be resubmitted.",
    };
  }

  const changes: Record<string, unknown> = {
    status: { before: current.status, after: "PENDING" },
  };
  addDiff(changes, "category", current.category, updated.category);
  addDiff(changes, "notes", current.notes, updated.notes);
  if (!isDirectorWithBill) {
    addDiff(changes, "billDate", current.billDate, updated.billDate);
    addDiff(changes, "vendorName", current.vendorName, updated.vendorName);
    addDiff(changes, "amountPaise", current.amountPaise, updated.amountPaise);
    addDiff(changes, "noBillReason", current.noBillReason, updated.noBillReason);
  }
  if (file && file.fileKey !== current.fileKey) {
    changes.fileKey = { before: current.fileKey, after: file.fileKey };
    changes.fileName = { before: current.fileName, after: file.fileName };
  }

  await store.insertAuditLog({
    expenseId,
    actorId: actor.id,
    action: "RESUBMITTED",
    changes,
    reason: null,
  });

  return { ok: true, expense: updated };
}

export async function softDeleteExpenseWithStore(
  store: ExpenseStore,
  params: SoftDeleteExpenseParams
): Promise<ExpenseResult> {
  const { expenseId, actor, reason } = params;

  if (actor.role !== "MANAGER") {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "Only the Financial Manager can delete approved records.",
    };
  }

  const parsed = reasonSchema.safeParse({ reason });
  if (!parsed.success) {
    return {
      ok: false,
      code: "INVALID",
      message: "Please provide a reason for deleting this record.",
    };
  }

  const found = await store.findExpenseWithSubmitter(expenseId);
  if (!found) {
    return { ok: false, code: "NOT_FOUND", message: "Expense not found." };
  }

  const now = new Date();
  const updated = await store.updateIfStatus(expenseId, "APPROVED", {
    status: "DELETED",
    deletedById: actor.id,
    deletedAt: now,
    decisionReason: parsed.data.reason,
    updatedAt: now,
  });

  if (!updated) {
    return {
      ok: false,
      code: "CONFLICT",
      message: "Only approved records can be deleted.",
    };
  }

  await store.insertAuditLog({
    expenseId,
    actorId: actor.id,
    action: "DELETED",
    changes: {
      status: { before: "APPROVED", after: "DELETED" },
    },
    reason: parsed.data.reason,
  });

  return { ok: true, expense: updated };
}

export function reviewExpense(
  tx: ExpenseTx,
  params: ReviewExpenseParams
): Promise<ExpenseResult> {
  return reviewExpenseWithStore(createDrizzleExpenseStore(tx), params);
}

export function resubmitExpense(
  tx: ExpenseTx,
  params: ResubmitExpenseParams
): Promise<ExpenseResult> {
  return resubmitExpenseWithStore(createDrizzleExpenseStore(tx), params);
}

export function softDeleteExpense(
  tx: ExpenseTx,
  params: SoftDeleteExpenseParams
): Promise<ExpenseResult> {
  return softDeleteExpenseWithStore(createDrizzleExpenseStore(tx), params);
}
