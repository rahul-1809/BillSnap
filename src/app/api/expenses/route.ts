import { NextResponse } from "next/server";
import { and, count, desc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { categories, expenseAuditLogs, expenses } from "@/db/schema";
import { requireRole } from "@/lib/auth-helpers";
import { handleApiError } from "@/lib/api-error";
import { getTodayIstIsoDate } from "@/lib/date";
import {
  directorSubmitSchema,
  normalizeCategoryKey,
  staffSubmitSchema,
} from "@/lib/expense-schemas";
import { consumeBillExtraction } from "@/lib/extraction-cache";
import { headBillObject } from "@/lib/r2";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import {
  MAX_FILE_SIZE_BYTES,
  isAllowedMimeType,
  validateBillFile,
} from "@/lib/upload-validation";

export const dynamic = "force-dynamic";

const listExpensesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

function getTodayIsoDate(): string {
  return getTodayIstIsoDate();
}

const EXPENSE_RESPONSE_COLUMNS = {
  id: expenses.id,
  status: expenses.status,
  hasBill: expenses.hasBill,
  noBillReason: expenses.noBillReason,
  billDate: expenses.billDate,
  vendorName: expenses.vendorName,
  amountPaise: expenses.amountPaise,
  category: expenses.category,
  notes: expenses.notes,
  fileName: expenses.fileName,
  decisionReason: expenses.decisionReason,
  submittedAt: expenses.submittedAt,
  reviewedAt: expenses.reviewedAt,
  createdAt: expenses.createdAt,
};

function isOwnedFileKey(userId: string, fileKey: string): boolean {
  return fileKey.startsWith(`bills/${userId}/`);
}

async function verifyUploadedBillObject(
  fileKey: string,
  declaredMimeType: string
): Promise<
  | { ok: true; mimeType: string; sizeBytes: number }
  | { ok: false; status: number; error: string }
> {
  const keyMatch = validateBillFile({
    name: fileKey,
    mimeType: declaredMimeType,
    sizeBytes: 1,
  });
  if (!keyMatch.ok) {
    return {
      ok: false,
      status: 400,
      error: "Uploaded bill file type does not match its reference.",
    };
  }

  const head = await headBillObject(fileKey);
  if (!head) {
    return {
      ok: false,
      status: 400,
      error: "Uploaded bill file could not be found. Please upload it again.",
    };
  }

  if (
    head.contentLength <= 0 ||
    head.contentLength > MAX_FILE_SIZE_BYTES
  ) {
    return {
      ok: false,
      status: 400,
      error: "Uploaded bill file size is invalid.",
    };
  }

  if (
    !head.contentType ||
    !isAllowedMimeType(head.contentType) ||
    head.contentType !== declaredMimeType
  ) {
    return {
      ok: false,
      status: 400,
      error: "Uploaded bill file type does not match stored content.",
    };
  }

  return {
    ok: true,
    mimeType: head.contentType,
    sizeBytes: head.contentLength,
  };
}

export async function GET(request: Request) {
  try {
    const user = await requireRole(["DIRECTOR", "MANAGER", "ASSISTANT"]);

    const { searchParams } = new URL(request.url);
    const parsedQuery = listExpensesQuerySchema.safeParse({
      page: searchParams.get("page") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
    });
    if (!parsedQuery.success) {
      return NextResponse.json(
        { error: "Invalid pagination parameters." },
        { status: 400 }
      );
    }

    const { page, limit } = parsedQuery.data;
    const offset = (page - 1) * limit;

    const whereClause = and(
      eq(expenses.submittedById, user.id),
      ne(expenses.status, "DELETED")
    );

    const [rows, totalResult] = await Promise.all([
      db
        .select(EXPENSE_RESPONSE_COLUMNS)
        .from(expenses)
        .where(whereClause)
        .orderBy(desc(expenses.submittedAt))
        .limit(limit)
        .offset(offset),
      db.select({ total: count() }).from(expenses).where(whereClause),
    ]);

    const totalCount = Number(totalResult[0]?.total ?? 0);
    const totalPages = Math.max(1, Math.ceil(totalCount / limit));

    // Never leak billDate/vendorName/amountPaise back to Director for pending/sent-back bills
    const sanitizedRows =
      user.role === "DIRECTOR"
        ? rows.map((row) =>
            row.hasBill &&
            (row.status === "PENDING" || row.status === "SENT_BACK")
              ? {
                  ...row,
                  billDate: null,
                  vendorName: null,
                  amountPaise: null,
                }
              : row
          )
        : rows;

    return NextResponse.json({
      expenses: sanitizedRows,
      pagination: {
        page,
        limit,
        totalCount,
        totalPages,
        hasMore: page < totalPages,
      },
    });
  } catch (err) {
    return handleApiError(err, "expenses GET", "Could not load bills.");
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireRole(["DIRECTOR", "MANAGER", "ASSISTANT"]);

    const limit = await checkRateLimit(`expense:create:user:${user.id}`, 60, 60 * 60);
    if (!limit.allowed) {
      return rateLimitResponse(
        limit.retryAfterSeconds,
        "Submission limit reached. Please wait before adding more bills."
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const now = new Date();

    if (user.role === "DIRECTOR") {
      const parsed = directorSubmitSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          {
            error:
              parsed.error.issues[0]?.message ??
              "Please check the highlighted fields.",
            issues: parsed.error.flatten().fieldErrors,
          },
          { status: 400 }
        );
      }

      const data = parsed.data;
      let verifiedFile: { mimeType: string; sizeBytes: number } | null = null;
      if (data.hasBill) {
        if (!isOwnedFileKey(user.id, data.fileKey)) {
          return NextResponse.json(
            { error: "Invalid uploaded bill reference for this account." },
            { status: 403 }
          );
        }
        const check = await verifyUploadedBillObject(
          data.fileKey,
          data.fileMimeType
        );
        if (!check.ok) {
          return NextResponse.json(
            { error: check.error },
            { status: check.status }
          );
        }
        verifiedFile = {
          mimeType: check.mimeType,
          sizeBytes: check.sizeBytes,
        };
      }

      // Strictly read AI results from server-side DB (never trust client-supplied ai* fields)
      const serverAi = data.hasBill
        ? await consumeBillExtraction(data.fileKey, user.id)
        : null;

      const created = await db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(expenses)
          .values({
            submittedById: user.id,
            status: "PENDING",
            hasBill: data.hasBill,
            noBillReason: null,
            billDate: data.hasBill
              ? (serverAi?.billDate ?? null)
              : getTodayIsoDate(),
            vendorName: data.hasBill ? (serverAi?.vendorName ?? null) : null,
            amountPaise: data.hasBill
              ? (serverAi?.amountPaise ?? null)
              : data.amountPaise,
            category: data.category,
            notes: data.notes ?? "",
            aiStatus: data.hasBill ? (serverAi?.aiStatus ?? "SKIPPED") : "SKIPPED",
            aiBillDate: data.hasBill ? (serverAi?.billDate ?? null) : null,
            aiVendorName: data.hasBill ? (serverAi?.vendorName ?? null) : null,
            aiAmountPaise: data.hasBill ? (serverAi?.amountPaise ?? null) : null,
            aiSuggestedCategories: data.hasBill
              ? (serverAi?.suggestedCategories ?? [])
              : [],
            aiError: data.hasBill ? (serverAi?.aiError ?? null) : null,
            fileKey: data.hasBill ? data.fileKey : null,
            fileName: data.hasBill ? data.fileName : null,
            fileMimeType: data.hasBill ? verifiedFile!.mimeType : null,
            fileSizeBytes: data.hasBill ? verifiedFile!.sizeBytes : null,
            submittedAt: now,
            createdAt: now,
            updatedAt: now,
          })
          .returning({
            id: expenses.id,
            status: expenses.status,
            hasBill: expenses.hasBill,
            noBillReason: expenses.noBillReason,
            category: expenses.category,
            notes: expenses.notes,
            fileName: expenses.fileName,
            decisionReason: expenses.decisionReason,
            submittedAt: expenses.submittedAt,
            reviewedAt: expenses.reviewedAt,
            createdAt: expenses.createdAt,
          });

        await tx.insert(expenseAuditLogs).values({
          expenseId: inserted.id,
          actorId: user.id,
          action: "SUBMITTED",
          changes: {
            status: { before: null, after: "PENDING" },
            hasBill: data.hasBill,
            category: data.category,
          },
          reason: null,
        });

        return inserted;
      });

      return NextResponse.json({ expense: created }, { status: 201 });
    }

    // ASSISTANT or MANAGER
    const parsed = staffSubmitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Please check the highlighted fields.",
          issues: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    let verifiedFile: { mimeType: string; sizeBytes: number } | null = null;
    if (data.hasBill) {
      if (!isOwnedFileKey(user.id, data.fileKey)) {
        return NextResponse.json(
          { error: "Invalid uploaded bill reference for this account." },
          { status: 403 }
        );
      }
      const check = await verifyUploadedBillObject(
        data.fileKey,
        data.fileMimeType
      );
      if (!check.ok) {
        return NextResponse.json(
          { error: check.error },
          { status: check.status }
        );
      }
      verifiedFile = {
        mimeType: check.mimeType,
        sizeBytes: check.sizeBytes,
      };
    }

    const serverAi = data.hasBill
      ? await consumeBillExtraction(data.fileKey, user.id)
      : null;

    const isManager = user.role === "MANAGER";
    const nextStatus = isManager ? "APPROVED" : "PENDING";

    const created = await db.transaction(async (tx) => {
      if (isManager) {
        const normalizedKey = normalizeCategoryKey(data.category);
        await tx
          .insert(categories)
          .values({
            name: data.category.trim(),
            normalizedKey,
            isDefault: false,
          })
          .onConflictDoNothing({ target: categories.normalizedKey });
      }

      const [inserted] = await tx
        .insert(expenses)
        .values({
          submittedById: user.id,
          reviewedById: isManager ? user.id : null,
          status: nextStatus,
          hasBill: data.hasBill,
          noBillReason: data.hasBill ? null : data.noBillReason,
          billDate: data.billDate,
          vendorName: data.vendorName ?? null,
          amountPaise: data.amountPaise,
          category: data.category.trim(),
          notes: data.notes ?? "",
          aiStatus: data.hasBill ? (serverAi?.aiStatus ?? "SKIPPED") : "SKIPPED",
          aiBillDate: data.hasBill ? (serverAi?.billDate ?? null) : null,
          aiVendorName: data.hasBill ? (serverAi?.vendorName ?? null) : null,
          aiAmountPaise: data.hasBill ? (serverAi?.amountPaise ?? null) : null,
          aiSuggestedCategories: data.hasBill
            ? (serverAi?.suggestedCategories ?? [])
            : [],
          aiError: data.hasBill ? (serverAi?.aiError ?? null) : null,
          fileKey: data.hasBill ? data.fileKey : null,
          fileName: data.hasBill ? data.fileName : null,
          fileMimeType: data.hasBill ? verifiedFile!.mimeType : null,
          fileSizeBytes: data.hasBill ? verifiedFile!.sizeBytes : null,
          submittedAt: now,
          reviewedAt: isManager ? now : null,
          createdAt: now,
          updatedAt: now,
        })
        .returning(EXPENSE_RESPONSE_COLUMNS);

      await tx.insert(expenseAuditLogs).values({
        expenseId: inserted.id,
        actorId: user.id,
        action: "SUBMITTED",
        changes: {
          status: { before: null, after: nextStatus },
          hasBill: data.hasBill,
          billDate: data.billDate,
          vendorName: data.vendorName ?? null,
          amountPaise: data.amountPaise,
          category: data.category.trim(),
        },
        reason: null,
      });

      return inserted;
    });

    return NextResponse.json({ expense: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "expenses POST", "Could not submit expense.");
  }
}
