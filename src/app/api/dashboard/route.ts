import { NextRequest, NextResponse } from "next/server";
import { inArray } from "drizzle-orm";
import { AuthError, requireRole } from "@/lib/auth-helpers";
import { db } from "@/db";
import { expenses } from "@/db/schema";
import { isValidCalendarDate } from "@/lib/expense-schemas";
import { computeDashboardMetrics } from "@/lib/dashboard";

export async function GET(request: NextRequest) {
  try {
    await requireRole(["DIRECTOR", "MANAGER"]);

    const { searchParams } = new URL(request.url);
    const fromParam = searchParams.get("from")?.trim() || null;
    const toParam = searchParams.get("to")?.trim() || null;

    if (fromParam && !isValidCalendarDate(fromParam)) {
      return NextResponse.json(
        { error: "Invalid 'from' date. Use YYYY-MM-DD." },
        { status: 400 }
      );
    }

    if (toParam && !isValidCalendarDate(toParam)) {
      return NextResponse.json(
        { error: "Invalid 'to' date. Use YYYY-MM-DD." },
        { status: 400 }
      );
    }

    if (fromParam && toParam && fromParam > toParam) {
      return NextResponse.json(
        { error: "'From' date cannot be after 'To' date." },
        { status: 400 }
      );
    }

    const rows = await db
      .select({
        id: expenses.id,
        status: expenses.status,
        billDate: expenses.billDate,
        amountPaise: expenses.amountPaise,
        aiAmountPaise: expenses.aiAmountPaise,
        vendorName: expenses.vendorName,
        category: expenses.category,
      })
      .from(expenses)
      .where(inArray(expenses.status, ["APPROVED", "PENDING"]));

    const metrics = computeDashboardMetrics(rows, {
      from: fromParam,
      to: toParam,
    });

    return NextResponse.json(metrics);
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("Dashboard GET error:", err);
    return NextResponse.json(
      { error: "Could not load dashboard metrics." },
      { status: 500 }
    );
  }
}
