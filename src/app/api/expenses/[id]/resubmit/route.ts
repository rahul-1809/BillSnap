import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { AuthError, requireRole } from "@/lib/auth-helpers";
import { resubmitExpense } from "@/lib/expenses";
import { consumeCachedExtraction } from "@/lib/extraction-cache";
import { isValidCalendarDate } from "@/lib/expense-schemas";
import { ALLOWED_MIME_TYPES, MAX_FILE_SIZE_BYTES } from "@/lib/upload-validation";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const resubmitRequestSchema = z.object({
  category: z.string().trim().min(1, "Please select or enter a category").max(80),
  notes: z.string().trim().max(1000).optional(),
  billDate: z
    .string()
    .trim()
    .refine(isValidCalendarDate, "Enter a valid calendar date (YYYY-MM-DD)")
    .nullable()
    .optional(),
  vendorName: z.string().trim().max(160).nullable().optional(),
  amountPaise: z.number().int().positive().nullable().optional(),
  noBillReason: z.string().trim().max(500).nullable().optional(),
  file: z
    .object({
      fileKey: z.string().trim().min(1),
      fileName: z.string().trim().min(1).max(255),
      fileMimeType: z.enum(ALLOWED_MIME_TYPES),
      fileSizeBytes: z.number().int().positive().max(MAX_FILE_SIZE_BYTES),
    })
    .nullable()
    .optional(),
  ai: z
    .object({
      aiStatus: z.enum(["SUCCESS", "FAILED", "SKIPPED"]).optional(),
      aiBillDate: z
        .string()
        .trim()
        .refine(isValidCalendarDate, "Enter a valid calendar date (YYYY-MM-DD)")
        .nullable()
        .optional(),
      aiVendorName: z.string().nullable().optional(),
      aiAmountPaise: z.number().int().positive().nullable().optional(),
      aiSuggestedCategories: z.array(z.string().trim().min(1).max(80)).max(10).optional(),
      aiError: z.string().trim().max(500).nullable().optional(),
    })
    .nullable()
    .optional(),
});

function statusForError(code: string): number {
  switch (code) {
    case "CONFLICT":
      return 409;
    case "FORBIDDEN":
      return 403;
    case "NOT_FOUND":
      return 404;
    default:
      return 400;
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  let sessionUser;
  try {
    sessionUser = await requireRole(["DIRECTOR", "MANAGER", "ASSISTANT"]);
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ error: "Expense not found" }, { status: 404 });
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

  const parsed = resubmitRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Please check the highlighted fields.",
      },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const cachedAi =
    data.file &&
    data.ai?.aiStatus !== "FAILED" &&
    !data.ai?.aiBillDate &&
    !data.ai?.aiVendorName &&
    data.ai?.aiAmountPaise == null
      ? consumeCachedExtraction(data.file.fileKey)
      : null;

  const resolvedAi = data.file
    ? {
        aiStatus: cachedAi ? ("SUCCESS" as const) : data.ai?.aiStatus,
        aiBillDate: data.ai?.aiBillDate ?? cachedAi?.billDate ?? null,
        aiVendorName: data.ai?.aiVendorName ?? cachedAi?.vendorName ?? null,
        aiAmountPaise: data.ai?.aiAmountPaise ?? cachedAi?.amountPaise ?? null,
        aiSuggestedCategories: data.ai?.aiSuggestedCategories?.length
          ? data.ai.aiSuggestedCategories
          : (cachedAi?.suggestedCategories ?? []),
        aiError: data.ai?.aiError ?? null,
      }
    : (data.ai ?? null);

  const result = await db.transaction((tx) =>
    resubmitExpense(tx, {
      expenseId: id,
      actor: sessionUser,
      fields: {
        category: data.category,
        notes: data.notes,
        billDate: data.billDate,
        vendorName: data.vendorName,
        amountPaise: data.amountPaise,
        noBillReason: data.noBillReason,
      },
      file: data.file ?? null,
      ai: resolvedAi,
    })
  );

  if (!result.ok) {
    return NextResponse.json(
      { error: result.message, code: result.code },
      { status: statusForError(result.code) }
    );
  }

  const exp = result.expense;
  const hideDirectorPendingFields =
    sessionUser.role === "DIRECTOR" && exp.hasBill;

  return NextResponse.json({
    expense: {
      id: exp.id,
      status: exp.status,
      hasBill: exp.hasBill,
      billDate: hideDirectorPendingFields ? null : exp.billDate,
      vendorName: hideDirectorPendingFields ? null : exp.vendorName,
      amountPaise: hideDirectorPendingFields ? null : exp.amountPaise,
      category: exp.category,
      notes: exp.notes,
      fileName: exp.fileName,
      decisionReason: exp.decisionReason,
      submittedAt: exp.submittedAt,
    },
  });
}
