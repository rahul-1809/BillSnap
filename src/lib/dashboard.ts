import type { ExpenseStatus } from "@/db/schema";

export interface DashboardExpenseRow {
  status: ExpenseStatus;
  billDate: string | null;
  amountPaise: number | null;
  category: string;
}

export interface DashboardRange {
  from?: string | null;
  to?: string | null;
}

export interface MonthlyTrendPoint {
  month: string; // YYYY-MM
  label: string; // e.g. "Dec 2026"
  totalPaise: number;
  count: number;
}

export interface CategoryBreakdownPoint {
  category: string;
  totalPaise: number;
  count: number;
  percentage: number;
}

export interface DashboardMetrics {
  totalSpendPaise: number;
  approvedCount: number;
  pendingCount: number;
  monthlyTrend: MonthlyTrendPoint[];
  categoryBreakdown: CategoryBreakdownPoint[];
  range: {
    from: string | null;
    to: string | null;
  };
}

const MONTH_SHORT_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function formatMonthLabel(yearMonth: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  if (!match) return yearMonth;
  const year = match[1];
  const monthIdx = Number.parseInt(match[2], 10) - 1;
  const name = MONTH_SHORT_NAMES[monthIdx];
  return name ? `${name} ${year}` : yearMonth;
}

/**
 * Pure dashboard aggregation helper.
 * - Counts ONLY APPROVED expenses (excludes PENDING, SENT_BACK, REJECTED, DELETED)
 *   filtered by billDate when `from` / `to` are provided.
 * - Counts ALL currently PENDING company bills across all submitters regardless of date filter.
 */
export function computeDashboardMetrics(
  rows: DashboardExpenseRow[],
  range: DashboardRange = {}
): DashboardMetrics {
  const from = range.from && range.from.trim() ? range.from.trim() : null;
  const to = range.to && range.to.trim() ? range.to.trim() : null;
  const hasDateFilter = Boolean(from || to);

  let totalSpendPaise = 0;
  let approvedCount = 0;
  let pendingCount = 0;

  const monthlyMap = new Map<string, { totalPaise: number; count: number }>();
  const categoryMap = new Map<string, { totalPaise: number; count: number }>();

  for (const row of rows) {
    if (row.status === "PENDING") {
      pendingCount += 1;
      continue;
    }

    if (row.status !== "APPROVED") {
      continue;
    }

    if (hasDateFilter) {
      if (!row.billDate) continue;
      if (from && row.billDate < from) continue;
      if (to && row.billDate > to) continue;
    }

    const amount =
      typeof row.amountPaise === "number" && Number.isFinite(row.amountPaise)
        ? row.amountPaise
        : 0;

    approvedCount += 1;
    totalSpendPaise += amount;

    if (row.billDate && /^\d{4}-\d{2}/.test(row.billDate)) {
      const monthKey = row.billDate.slice(0, 7);
      const current = monthlyMap.get(monthKey) ?? { totalPaise: 0, count: 0 };
      current.totalPaise += amount;
      current.count += 1;
      monthlyMap.set(monthKey, current);
    }

    const categoryKey = row.category.trim() || "Uncategorized";
    const catCurrent = categoryMap.get(categoryKey) ?? {
      totalPaise: 0,
      count: 0,
    };
    catCurrent.totalPaise += amount;
    catCurrent.count += 1;
    categoryMap.set(categoryKey, catCurrent);
  }

  const monthlyTrend: MonthlyTrendPoint[] = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, data]) => ({
      month,
      label: formatMonthLabel(month),
      totalPaise: data.totalPaise,
      count: data.count,
    }));

  const categoryBreakdown: CategoryBreakdownPoint[] = Array.from(
    categoryMap.entries()
  )
    .map(([category, data]) => ({
      category,
      totalPaise: data.totalPaise,
      count: data.count,
      percentage:
        totalSpendPaise > 0
          ? Math.round((data.totalPaise / totalSpendPaise) * 1000) / 10
          : 0,
    }))
    .sort(
      (a, b) =>
        b.totalPaise - a.totalPaise || a.category.localeCompare(b.category)
    );

  return {
    totalSpendPaise,
    approvedCount,
    pendingCount,
    monthlyTrend,
    categoryBreakdown,
    range: { from, to },
  };
}
