import { NextResponse } from "next/server";
import { and, count, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { categories, expenseAuditLogs, expenses } from "@/db/schema";
import { AuthError, requireRole } from "@/lib/auth-helpers";
import {
  directorSubmitSchema,
  normalizeCategoryKey,
  staffSubmitSchema,
} from "@/lib/expense-schemas";
import { consumeCachedExtraction } from "@/lib/extraction-cache";

export const dynamic = "force-dynamic";

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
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

export async function GET(request: Request) {
  let user;
  try {
    user = await requireRole(["DIRECTOR", "MANAGER", "ASSISTANT"]);
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const pageRaw = Number.parseInt(searchParams.get("page") ?? "1", 10);
  const limitRaw = Number.parseInt(searchParams.get("limit") ?? "20", 10);
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  const limit =
    Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 100) : 20;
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
}

export async function POST(request: Request) {
  let user;
  try {
    user = await requireRole(["DIRECTOR", "MANAGER", "ASSISTANT"]);
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
    if (data.hasBill && !isOwnedFileKey(user.id, data.fileKey)) {
      return NextResponse.json(
        { error: "Invalid uploaded bill reference for this account." },
        { status: 403 }
      );
    }

    const cachedAi =
      data.hasBill &&
      data.aiStatus !== "FAILED" &&
      !data.aiBillDate &&
      !data.aiVendorName &&
      data.aiAmountPaise == null
        ? consumeCachedExtraction(data.fileKey)
        : null;

    const resolvedAiBillDate = data.hasBill
      ? (data.aiBillDate ?? cachedAi?.billDate ?? null)
      : null;
    const resolvedAiVendorName = data.hasBill
      ? (data.aiVendorName ?? cachedAi?.vendorName ?? null)
      : null;
    const resolvedAiAmountPaise = data.hasBill
      ? (data.aiAmountPaise ?? cachedAi?.amountPaise ?? null)
      : null;
    const resolvedAiSuggestedCategories = data.hasBill
      ? (data.aiSuggestedCategories?.length
          ? data.aiSuggestedCategories
          : cachedAi?.suggestedCategories ?? [])
      : [];
    const resolvedAiStatus = data.hasBill
      ? (cachedAi ? "SUCCESS" : (data.aiStatus ?? "SKIPPED"))
      : "SKIPPED";

    const created = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(expenses)
        .values({
          submittedById: user.id,
          status: "PENDING",
          hasBill: data.hasBill,
          noBillReason: null,
          billDate: data.hasBill ? resolvedAiBillDate : getTodayIsoDate(),
          vendorName: data.hasBill ? resolvedAiVendorName : null,
          amountPaise: data.hasBill ? resolvedAiAmountPaise : data.amountPaise,
          category: data.category,
          notes: data.notes ?? "",
          aiStatus: resolvedAiStatus,
          aiBillDate: resolvedAiBillDate,
          aiVendorName: resolvedAiVendorName,
          aiAmountPaise: resolvedAiAmountPaise,
          aiSuggestedCategories: resolvedAiSuggestedCategories,
          aiError: data.hasBill ? (data.aiError ?? null) : null,
          fileKey: data.hasBill ? data.fileKey : null,
          fileName: data.hasBill ? data.fileName : null,
          fileMimeType: data.hasBill ? data.fileMimeType : null,
          fileSizeBytes: data.hasBill ? data.fileSizeBytes : null,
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

    // Never expose billDate/vendorName/amountPaise/fileKey/ai* back to Director on bill submit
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
  if (data.hasBill && !isOwnedFileKey(user.id, data.fileKey)) {
    return NextResponse.json(
      { error: "Invalid uploaded bill reference for this account." },
      { status: 403 }
    );
  }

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
        aiStatus: data.hasBill ? (data.aiStatus ?? "SKIPPED") : "SKIPPED",
        aiBillDate: data.hasBill ? (data.aiBillDate ?? null) : null,
        aiVendorName: data.hasBill ? (data.aiVendorName ?? null) : null,
        aiAmountPaise: data.hasBill ? (data.aiAmountPaise ?? null) : null,
        aiSuggestedCategories: data.hasBill
          ? (data.aiSuggestedCategories ?? [])
          : [],
        aiError: data.hasBill ? (data.aiError ?? null) : null,
        fileKey: data.hasBill ? data.fileKey : null,
        fileName: data.hasBill ? data.fileName : null,
        fileMimeType: data.hasBill ? data.fileMimeType : null,
        fileSizeBytes: data.hasBill ? data.fileSizeBytes : null,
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
}
