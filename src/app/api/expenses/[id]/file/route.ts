import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { expenses, users } from "@/db/schema";
import { AuthError, requireRole } from "@/lib/auth-helpers";
import { canViewExpense } from "@/lib/expense-access";
import { getSignedBillUrl } from "@/lib/r2";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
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

  const [row] = await db
    .select({
      submittedById: expenses.submittedById,
      submittedByRole: users.role,
      reviewedById: expenses.reviewedById,
      status: expenses.status,
      fileKey: expenses.fileKey,
    })
    .from(expenses)
    .innerJoin(users, eq(expenses.submittedById, users.id))
    .where(eq(expenses.id, id))
    .limit(1);

  if (!row || !row.fileKey) {
    return NextResponse.json({ error: "Bill file not found" }, { status: 404 });
  }

  if (
    !canViewExpense(sessionUser, {
      submittedById: row.submittedById,
      submittedByRole: row.submittedByRole,
      reviewedById: row.reviewedById,
      status: row.status,
    })
  ) {
    return NextResponse.json(
      { error: "You do not have permission to view this bill file" },
      { status: 403 }
    );
  }

  let url: string;
  try {
    url = await getSignedBillUrl(row.fileKey, 300);
  } catch (err) {
    console.error("Failed to generate signed bill URL:", err);
    return NextResponse.json(
      { error: "Could not access bill file. Please try again." },
      { status: 500 }
    );
  }

  const mode = new URL(request.url).searchParams.get("mode");

  if (mode === "json") {
    return NextResponse.json({ url });
  }

  return NextResponse.redirect(url, { status: 302 });
}
