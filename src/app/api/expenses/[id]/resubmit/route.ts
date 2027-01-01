import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { requireRole } from "@/lib/auth-helpers";
import { handleApiError } from "@/lib/api-error";
import { resubmitExpense } from "@/lib/expenses";
import { consumeBillExtraction } from "@/lib/extraction-cache";
import {
  BILL_FILE_KEY_REGEX,
  isValidCalendarDate,
} from "@/lib/expense-schemas";
import { headBillObject } from "@/lib/r2";
import {
  ALLOWED_MIME_TYPES,
  MAX_FILE_SIZE_BYTES,
  isAllowedMimeType,
  validateBillFile,
} from "@/lib/upload-validation";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const resubmitRequestSchema = z.object({
  category: z
    .string()
    .trim()
    .min(1, "Please select or enter a category")
    .max(80),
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
      fileKey: z
        .string()
        .trim()
        .regex(BILL_FILE_KEY_REGEX, "Invalid uploaded bill file reference."),
      fileName: z.string().trim().min(1).max(255),
      fileMimeType: z.enum(ALLOWED_MIME_TYPES),
      fileSizeBytes: z.number().int().positive().max(MAX_FILE_SIZE_BYTES),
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
  try {
    const sessionUser = await requireRole(["DIRECTOR", "MANAGER", "ASSISTANT"]);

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
    let verifiedFile: {
      fileKey: string;
      fileName: string;
      fileMimeType: string;
      fileSizeBytes: number;
    } | null = null;
    let resolvedAi: {
      aiStatus: "SUCCESS" | "FAILED" | "SKIPPED";
      aiBillDate: string | null;
      aiVendorName: string | null;
      aiAmountPaise: number | null;
      aiSuggestedCategories: string[];
      aiError: string | null;
    } | null = null;

    if (data.file) {
      if (!data.file.fileKey.startsWith(`bills/${sessionUser.id}/`)) {
        return NextResponse.json(
          { error: "Invalid uploaded bill reference for this account." },
          { status: 403 }
        );
      }

      const keyCheck = validateBillFile({
        name: data.file.fileKey,
        mimeType: data.file.fileMimeType,
        sizeBytes: 1,
      });
      if (!keyCheck.ok) {
        return NextResponse.json(
          { error: "Uploaded bill file type does not match its reference." },
          { status: 400 }
        );
      }

      const head = await headBillObject(data.file.fileKey);
      if (!head) {
        return NextResponse.json(
          {
            error:
              "Uploaded bill file could not be found. Please upload it again.",
          },
          { status: 400 }
        );
      }
      if (
        head.contentLength <= 0 ||
        head.contentLength > MAX_FILE_SIZE_BYTES ||
        !head.contentType ||
        !isAllowedMimeType(head.contentType) ||
        head.contentType !== data.file.fileMimeType
      ) {
        return NextResponse.json(
          { error: "Uploaded bill file metadata does not match stored content." },
          { status: 400 }
        );
      }

      verifiedFile = {
        fileKey: data.file.fileKey,
        fileName: data.file.fileName,
        fileMimeType: head.contentType,
        fileSizeBytes: head.contentLength,
      };

      // Strictly read AI extraction from server-side DB (never trust client-supplied ai*)
      const serverAi = await consumeBillExtraction(
        data.file.fileKey,
        sessionUser.id
      );
      resolvedAi = serverAi
        ? {
            aiStatus: serverAi.aiStatus,
            aiBillDate: serverAi.billDate,
            aiVendorName: serverAi.vendorName,
            aiAmountPaise: serverAi.amountPaise,
            aiSuggestedCategories: serverAi.suggestedCategories,
            aiError: serverAi.aiError,
          }
        : {
            aiStatus: "SKIPPED",
            aiBillDate: null,
            aiVendorName: null,
            aiAmountPaise: null,
            aiSuggestedCategories: [],
            aiError: null,
          };
    }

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
        file: verifiedFile,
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
  } catch (err) {
    return handleApiError(
      err,
      "expenses/[id]/resubmit POST",
      "Could not resubmit expense."
    );
  }
}
