import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { expenseAuditLogs, expenses, users } from "@/db/schema";
import { requireRole } from "@/lib/auth-helpers";
import { handleApiError } from "@/lib/api-error";
import { canViewExpense } from "@/lib/expense-access";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeAuditChanges(
  changes: Record<string, unknown>,
  includeFileKeys: boolean
): Record<string, unknown> {
  if (includeFileKeys) return changes;
  const filtered: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(changes)) {
    if (key === "fileKey") continue;
    filtered[key] = value;
  }
  return filtered;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const sessionUser = await requireRole(["DIRECTOR", "MANAGER", "ASSISTANT"]);

    const { id } = await context.params;
    if (!UUID_REGEX.test(id)) {
      return NextResponse.json({ error: "Expense not found" }, { status: 404 });
    }

    const [row] = await db
      .select({
        expense: expenses,
        submittedByName: users.name,
        submittedByRole: users.role,
      })
      .from(expenses)
      .innerJoin(users, eq(expenses.submittedById, users.id))
      .where(eq(expenses.id, id))
      .limit(1);

    if (!row) {
      return NextResponse.json({ error: "Expense not found" }, { status: 404 });
    }

    const exp = row.expense;

    if (
      !canViewExpense(sessionUser, {
        submittedById: exp.submittedById,
        submittedByRole: row.submittedByRole,
        reviewedById: exp.reviewedById,
        status: exp.status,
      })
    ) {
      return NextResponse.json(
        { error: "You do not have permission to view this expense." },
        { status: 403 }
      );
    }

    const hideDirectorPendingFields =
      sessionUser.role === "DIRECTOR" &&
      exp.hasBill &&
      (exp.status === "PENDING" || exp.status === "SENT_BACK");

    let reviewedByName: string | null = null;
    if (exp.reviewedById) {
      const [reviewer] = await db
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, exp.reviewedById))
        .limit(1);
      reviewedByName = reviewer?.name ?? null;
    }

    let deletedByName: string | null = null;
    if (exp.deletedById && sessionUser.role === "MANAGER") {
      const [deleter] = await db
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, exp.deletedById))
        .limit(1);
      deletedByName = deleter?.name ?? null;
    }

    const rawLogs = await db
      .select({
        id: expenseAuditLogs.id,
        action: expenseAuditLogs.action,
        changes: expenseAuditLogs.changes,
        reason: expenseAuditLogs.reason,
        createdAt: expenseAuditLogs.createdAt,
        actorName: users.name,
        actorRole: users.role,
      })
      .from(expenseAuditLogs)
      .innerJoin(users, eq(expenseAuditLogs.actorId, users.id))
      .where(eq(expenseAuditLogs.expenseId, exp.id))
      .orderBy(desc(expenseAuditLogs.createdAt));

    const auditLogs = rawLogs.map((log) => ({
      id: log.id,
      action: log.action,
      reason: log.reason,
      createdAt: log.createdAt,
      actorName: log.actorName,
      actorRole: log.actorRole,
      changes: hideDirectorPendingFields
        ? {}
        : sanitizeAuditChanges(log.changes, false),
    }));

    return NextResponse.json({
      expense: {
        id: exp.id,
        status: exp.status,
        hasBill: exp.hasBill,
        noBillReason: exp.noBillReason,
        submittedById: exp.submittedById,
        submittedByName: row.submittedByName,
        submittedByRole: row.submittedByRole,
        reviewedById: exp.reviewedById,
        reviewedByName,
        deletedByName,
        billDate: hideDirectorPendingFields ? null : exp.billDate,
        vendorName: hideDirectorPendingFields ? null : exp.vendorName,
        amountPaise: hideDirectorPendingFields ? null : exp.amountPaise,
        category: exp.category,
        notes: exp.notes,
        fileName: exp.fileName,
        fileMimeType: exp.fileMimeType,
        fileSizeBytes: exp.fileSizeBytes,
        decisionReason: exp.decisionReason,
        aiStatus: hideDirectorPendingFields ? undefined : exp.aiStatus,
        aiSuggestedCategories: hideDirectorPendingFields
          ? []
          : (exp.aiSuggestedCategories ?? []),
        submittedAt: exp.submittedAt,
        reviewedAt: exp.reviewedAt,
        deletedAt: exp.deletedAt,
        createdAt: exp.createdAt,
        updatedAt: exp.updatedAt,
      },
      auditLogs,
    });
  } catch (err) {
    return handleApiError(err, "expenses/[id] GET", "Could not load expense.");
  }
}
