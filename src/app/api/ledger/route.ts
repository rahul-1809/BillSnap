import { NextResponse } from "next/server";
import { and, desc, eq, gte, ilike, lte, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { expenses, users } from "@/db/schema";
import type { ExpenseStatus } from "@/db/schema";
import { AuthError, requireRole } from "@/lib/auth-helpers";
import { isValidCalendarDate } from "@/lib/expense-schemas";

export const dynamic = "force-dynamic";

const VALID_STATUSES: ExpenseStatus[] = [
  "PENDING",
  "APPROVED",
  "SENT_BACK",
  "REJECTED",
  "DELETED",
];

export async function GET(request: Request) {
  let sessionUser;
  try {
    sessionUser = await requireRole(["DIRECTOR", "MANAGER"]);
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const statusParam = searchParams.get("status")?.trim().toUpperCase() ?? "";
  const categoryParam = searchParams.get("category")?.trim() ?? "";
  const fromParam = searchParams.get("from")?.trim() ?? "";
  const toParam = searchParams.get("to")?.trim() ?? "";
  const qParam = searchParams.get("q")?.trim() ?? "";

  const conditions: SQL[] = [];

  if (sessionUser.role === "DIRECTOR") {
    // Directors always see APPROVED company bills only
    conditions.push(eq(expenses.status, "APPROVED"));
  } else if (
    statusParam &&
    VALID_STATUSES.includes(statusParam as ExpenseStatus)
  ) {
    conditions.push(eq(expenses.status, statusParam as ExpenseStatus));
  }

  if (categoryParam) {
    conditions.push(ilike(expenses.category, categoryParam));
  }

  if (fromParam && isValidCalendarDate(fromParam)) {
    conditions.push(gte(expenses.billDate, fromParam));
  }

  if (toParam && isValidCalendarDate(toParam)) {
    conditions.push(lte(expenses.billDate, toParam));
  }

  if (qParam) {
    const pattern = `%${qParam}%`;
    const searchCond = or(
      ilike(expenses.vendorName, pattern),
      ilike(expenses.notes, pattern),
      ilike(expenses.category, pattern)
    );
    if (searchCond) {
      conditions.push(searchCond);
    }
  }

  const rows = await db
    .select({
      id: expenses.id,
      status: expenses.status,
      hasBill: expenses.hasBill,
      billDate: expenses.billDate,
      vendorName: expenses.vendorName,
      amountPaise: expenses.amountPaise,
      category: expenses.category,
      notes: expenses.notes,
      submittedAt: expenses.submittedAt,
      submittedByName: users.name,
      submittedByRole: users.role,
    })
    .from(expenses)
    .innerJoin(users, eq(expenses.submittedById, users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(expenses.billDate), desc(expenses.submittedAt))
    .limit(500);

  return NextResponse.json({
    expenses: rows.map((row) => ({
      ...row,
      submittedAt: row.submittedAt.toISOString(),
    })),
  });
}
