import { NextResponse } from "next/server";
import { db } from "@/db";
import { requireRole } from "@/lib/auth-helpers";
import { handleApiError } from "@/lib/api-error";
import { reasonSchema } from "@/lib/expense-schemas";
import { softDeleteExpense } from "@/lib/expenses";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    const sessionUser = await requireRole(["MANAGER"]);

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

    const parsed = reasonSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Please provide a reason for deleting this record.",
        },
        { status: 400 }
      );
    }

    const result = await db.transaction((tx) =>
      softDeleteExpense(tx, {
        expenseId: id,
        actor: sessionUser,
        reason: parsed.data.reason,
      })
    );

    if (!result.ok) {
      return NextResponse.json(
        { error: result.message, code: result.code },
        { status: statusForError(result.code) }
      );
    }

    return NextResponse.json({
      expense: {
        id: result.expense.id,
        status: result.expense.status,
        decisionReason: result.expense.decisionReason,
        deletedAt: result.expense.deletedAt,
      },
    });
  } catch (err) {
    return handleApiError(
      err,
      "expenses/[id]/delete POST",
      "Could not delete record."
    );
  }
}
