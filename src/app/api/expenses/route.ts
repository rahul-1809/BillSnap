import { NextResponse } from "next/server";
import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { categories, expenseAuditLogs, expenses } from "@/db/schema";
import { AuthError, requireRole } from "@/lib/auth-helpers";
import {
  directorSubmitSchema,
  normalizeCategoryKey,
  staffSubmitSchema,
} from "@/lib/expense-schemas";

export const dynamic = "force-dynamic";

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function GET() {
  let user;
  try {
    user = await requireRole(["DIRECTOR", "MANAGER", "ASSISTANT"]);
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rows = await db
    .select({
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
    })
    .from(expenses)
    .where(
      and(
        eq(expenses.submittedById, user.id),
        ne(expenses.status, "DELETED")
      )
    )
    .orderBy(desc(expenses.submittedAt));

  return NextResponse.json({ expenses: rows });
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
    if (data.hasBill && !data.fileKey) {
      return NextResponse.json(
        { error: "Please upload a bill image or PDF before submitting." },
        { status: 400 }
      );
    }

    const created = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(expenses)
        .values({
          submittedById: user.id,
          status: "PENDING",
          hasBill: data.hasBill,
          noBillReason: null,
          billDate: data.hasBill
            ? (data.aiBillDate ?? null)
            : getTodayIsoDate(),
          vendorName: data.hasBill ? (data.aiVendorName ?? null) : null,
          amountPaise: data.hasBill
            ? (data.aiAmountPaise ?? null)
            : data.amountPaise,
          category: data.category,
          notes: data.notes ?? "",
          aiStatus: data.hasBill ? (data.aiStatus ?? "SKIPPED") : "SKIPPED",
          aiBillDate: data.hasBill ? (data.aiBillDate ?? null) : null,
          aiVendorName: data.hasBill ? (data.aiVendorName ?? null) : null,
          aiAmountPaise: data.hasBill ? (data.aiAmountPaise ?? null) : null,
          aiSuggestedCategories: data.hasBill
            ? (data.aiSuggestedCategories ?? [])
            : [],
          aiError: data.hasBill ? (data.aiError ?? null) : null,
          fileKey: data.hasBill ? (data.fileKey ?? null) : null,
          fileName: data.hasBill ? (data.fileName ?? null) : null,
          fileMimeType: data.hasBill ? (data.fileMimeType ?? null) : null,
          fileSizeBytes: data.hasBill ? (data.fileSizeBytes ?? null) : null,
          submittedAt: now,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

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
  if (data.hasBill && !data.fileKey) {
    return NextResponse.json(
      { error: "Please upload a bill image or PDF before submitting." },
      { status: 400 }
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
        fileKey: data.hasBill ? (data.fileKey ?? null) : null,
        fileName: data.hasBill ? (data.fileName ?? null) : null,
        fileMimeType: data.hasBill ? (data.fileMimeType ?? null) : null,
        fileSizeBytes: data.hasBill ? (data.fileSizeBytes ?? null) : null,
        submittedAt: now,
        reviewedAt: isManager ? now : null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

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
