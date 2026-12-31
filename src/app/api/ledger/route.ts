import { NextResponse } from "next/server";
import { and, count, desc, eq, gte, ilike, lte, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { expenses, users } from "@/db/schema";
import type { ExpenseStatus } from "@/db/schema";
import { AuthError, requireRole } from "@/lib/auth-helpers";
import { isValidCalendarDate } from "@/lib/expense-schemas";

export const dynamic = "force-dynamic";

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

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

  const pageRaw = Number.parseInt(searchParams.get("page") ?? "1", 10);
  const limitRaw = Number.parseInt(
    searchParams.get("limit") ?? String(DEFAULT_PAGE_SIZE),
    10
  );
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  const limit =
    Number.isFinite(limitRaw) && limitRaw > 0
      ? Math.min(limitRaw, MAX_PAGE_SIZE)
      : DEFAULT_PAGE_SIZE;
  const offset = (page - 1) * limit;

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, totalResult] = await Promise.all([
    db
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
      .where(whereClause)
      .orderBy(desc(expenses.billDate), desc(expenses.submittedAt))
      .limit(limit)
      .offset(offset),
    db.select({ total: count() }).from(expenses).where(whereClause),
  ]);

  const totalCount = Number(totalResult[0]?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalCount / limit));

  return NextResponse.json({
    expenses: rows.map((row) => ({
      ...row,
      submittedAt: row.submittedAt.toISOString(),
    })),
    pagination: {
      page,
      limit,
      totalCount,
      totalPages,
      hasMore: page < totalPages,
    },
  });
}
