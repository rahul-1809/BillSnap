import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { requireRole } from "@/lib/auth-helpers";
import { handleApiError } from "@/lib/api-error";
import { reviewExpense } from "@/lib/expenses";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const reviewRequestSchema = z
  .object({
    action: z.enum(["APPROVE", "SEND_BACK", "REJECT"]),
    fields: z
      .object({
        billDate: z.string().optional(),
        vendorName: z.string().nullable().optional(),
        amountPaise: z.number().optional(),
        category: z.string().optional(),
        notes: z.string().optional(),
      })
      .strict()
      .optional(),
    reason: z.string().optional(),
  })
  .strict();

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
    const sessionUser = await requireRole(["MANAGER", "ASSISTANT"]);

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

    const parsed = reviewRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Invalid review request payload.",
        },
        { status: 400 }
      );
    }

    const result = await db.transaction((tx) =>
      reviewExpense(tx, {
        expenseId: id,
        actor: sessionUser,
        action: parsed.data.action,
        fields: parsed.data.fields,
        reason: parsed.data.reason,
      })
    );

    if (!result.ok) {
      return NextResponse.json(
        { error: result.message, code: result.code },
        { status: statusForError(result.code) }
      );
    }

    const exp = result.expense;
    return NextResponse.json({
      expense: {
        id: exp.id,
        status: exp.status,
        billDate: exp.billDate,
        vendorName: exp.vendorName,
        amountPaise: exp.amountPaise,
        category: exp.category,
        notes: exp.notes,
        decisionReason: exp.decisionReason,
        reviewedById: exp.reviewedById,
        reviewedAt: exp.reviewedAt,
      },
    });
  } catch (err) {
    return handleApiError(
      err,
      "expenses/[id]/review POST",
      "Could not save review decision."
    );
  }
}
