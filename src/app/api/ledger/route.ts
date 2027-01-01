import { NextResponse } from "next/server";
import { and, count, desc, eq, gte, ilike, lte, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { expenses, users } from "@/db/schema";
import { requireRole } from "@/lib/auth-helpers";
import { handleApiError } from "@/lib/api-error";
import { isValidCalendarDate } from "@/lib/expense-schemas";

export const dynamic = "force-dynamic";

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

const VALID_STATUSES = [
  "PENDING",
  "APPROVED",
  "SENT_BACK",
  "REJECTED",
  "DELETED",
] as const;

const ledgerQuerySchema = z.object({
  status: z.enum(VALID_STATUSES).optional(),
  category: z.string().trim().max(80).optional(),
  from: z
    .string()
    .trim()
    .refine(isValidCalendarDate, "Invalid 'from' date. Use YYYY-MM-DD.")
    .optional(),
  to: z
    .string()
    .trim()
    .refine(isValidCalendarDate, "Invalid 'to' date. Use YYYY-MM-DD.")
    .optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_PAGE_SIZE)
    .default(DEFAULT_PAGE_SIZE),
});

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

export async function GET(request: Request) {
  try {
    const sessionUser = await requireRole(["DIRECTOR", "MANAGER"]);

    const { searchParams } = new URL(request.url);
    const rawStatus = searchParams.get("status")?.trim().toUpperCase() || undefined;
    const parsed = ledgerQuerySchema.safeParse({
      status: rawStatus,
      category: searchParams.get("category") || undefined,
      from: searchParams.get("from") || undefined,
      to: searchParams.get("to") || undefined,
      q: searchParams.get("q") || undefined,
      page: searchParams.get("page") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid ledger filters." },
        { status: 400 }
      );
    }

    const { status, category, from, to, q, page, limit } = parsed.data;
    if (from && to && from > to) {
      return NextResponse.json(
        { error: "'From' date cannot be after 'To' date." },
        { status: 400 }
      );
    }

    const conditions: SQL[] = [];

    if (sessionUser.role === "DIRECTOR") {
      // Directors always see APPROVED company bills only
      conditions.push(eq(expenses.status, "APPROVED"));
    } else if (status) {
      conditions.push(eq(expenses.status, status));
    }

    if (category) {
      conditions.push(ilike(expenses.category, escapeLike(category)));
    }

    if (from) {
      conditions.push(gte(expenses.billDate, from));
    }

    if (to) {
      conditions.push(lte(expenses.billDate, to));
    }

    if (q) {
      const pattern = `%${escapeLike(q)}%`;
      const searchCond = or(
        ilike(expenses.vendorName, pattern),
        ilike(expenses.notes, pattern),
        ilike(expenses.category, pattern)
      );
      if (searchCond) {
        conditions.push(searchCond);
      }
    }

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
  } catch (err) {
    return handleApiError(err, "ledger GET", "Could not load ledger.");
  }
}
