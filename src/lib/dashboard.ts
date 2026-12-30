import type { ExpenseStatus } from "@/db/schema";

export interface DashboardExpenseRow {
  id?: string;
  status: ExpenseStatus;
  billDate: string | null;
  amountPaise: number | null;
  aiAmountPaise?: number | null;
  vendorName?: string | null;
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

export interface DailyTrendPoint {
  date: string; // YYYY-MM-DD
  label: string; // e.g. "12 Dec"
  totalPaise: number;
  count: number;
}

export interface CategoryBreakdownPoint {
  category: string;
  totalPaise: number;
  count: number;
  percentage: number;
}

export interface TopVendorPoint {
  vendor: string;
  totalPaise: number;
  count: number;
  percentage: number;
}

export interface RecentApprovedItem {
  id: string;
  billDate: string | null;
  vendorName: string | null;
  category: string;
  amountPaise: number;
}

export interface DashboardMetrics {
  totalSpendPaise: number;
  previousPeriodSpendPaise: number | null;
  spendDeltaPct: number | null;
  approvedCount: number;
  averageBillPaise: number;
  pendingCount: number;
  pendingAmountPaise: number;
  topCategory: CategoryBreakdownPoint | null;
  useDailyTrend: boolean;
  dailyTrend: DailyTrendPoint[];
  monthlyTrend: MonthlyTrendPoint[];
  categoryBreakdown: CategoryBreakdownPoint[];
  topVendors: TopVendorPoint[];
  recentApproved: RecentApprovedItem[];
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

export function formatDayLabel(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const day = Number.parseInt(match[3], 10);
  const monthIdx = Number.parseInt(match[2], 10) - 1;
  const name = MONTH_SHORT_NAMES[monthIdx];
  return name ? `${day} ${name}` : isoDate;
}

function daysBetweenInclusive(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 0;
  return Math.floor((end - start) / 86_400_000) + 1;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const ts = Date.parse(`${isoDate}T00:00:00Z`) + deltaDays * 86_400_000;
  return new Date(ts).toISOString().slice(0, 10);
}

/**
 * Pure dashboard aggregation helper.
 * - Counts ONLY APPROVED expenses (excludes PENDING, SENT_BACK, REJECTED, DELETED)
 *   filtered by billDate when `from` / `to` are provided.
 * - Counts ALL currently PENDING company bills across all submitters regardless of date filter.
 * - Computes period-over-period delta, daily velocity (for ranges <= 45 days),
 *   category mix (top 5 + Other), top 5 vendors, and latest 5 approved bills.
 */
export function computeDashboardMetrics(
  rows: DashboardExpenseRow[],
  range: DashboardRange = {}
): DashboardMetrics {
  const from = range.from && range.from.trim() ? range.from.trim() : null;
  const to = range.to && range.to.trim() ? range.to.trim() : null;
  const hasDateFilter = Boolean(from || to);

  const rangeDays = from && to ? daysBetweenInclusive(from, to) : 0;
  const prevFrom =
    from && to && rangeDays > 0 ? shiftIsoDate(from, -rangeDays) : null;
  const prevTo = from && to && rangeDays > 0 ? shiftIsoDate(from, -1) : null;
  const useDailyTrend = Boolean(from && to && rangeDays > 0 && rangeDays <= 45);

  let totalSpendPaise = 0;
  let previousPeriodSpendPaise = 0;
  let approvedCount = 0;
  let pendingCount = 0;
  let pendingAmountPaise = 0;

  const monthlyMap = new Map<string, { totalPaise: number; count: number }>();
  const dailyMap = new Map<string, { totalPaise: number; count: number }>();
  const categoryMap = new Map<string, { totalPaise: number; count: number }>();
  const vendorMap = new Map<string, { totalPaise: number; count: number }>();
  const approvedInRange: RecentApprovedItem[] = [];

  for (const row of rows) {
    if (row.status === "PENDING") {
      pendingCount += 1;
      const pendingAmt =
        typeof row.amountPaise === "number" && Number.isFinite(row.amountPaise)
          ? row.amountPaise
          : typeof row.aiAmountPaise === "number" &&
              Number.isFinite(row.aiAmountPaise)
            ? row.aiAmountPaise
            : 0;
      pendingAmountPaise += Math.max(0, pendingAmt);
      continue;
    }

    if (row.status !== "APPROVED") {
      continue;
    }

    const amount =
      typeof row.amountPaise === "number" && Number.isFinite(row.amountPaise)
        ? row.amountPaise
        : 0;

    if (prevFrom && prevTo && row.billDate) {
      if (row.billDate >= prevFrom && row.billDate <= prevTo) {
        previousPeriodSpendPaise += amount;
      }
    }

    if (hasDateFilter) {
      if (!row.billDate) continue;
      if (from && row.billDate < from) continue;
      if (to && row.billDate > to) continue;
    }

    approvedCount += 1;
    totalSpendPaise += amount;

    if (row.billDate && /^\d{4}-\d{2}/.test(row.billDate)) {
      const monthKey = row.billDate.slice(0, 7);
      const current = monthlyMap.get(monthKey) ?? { totalPaise: 0, count: 0 };
      current.totalPaise += amount;
      current.count += 1;
      monthlyMap.set(monthKey, current);

      if (/^\d{4}-\d{2}-\d{2}$/.test(row.billDate)) {
        const dayCurrent = dailyMap.get(row.billDate) ?? {
          totalPaise: 0,
          count: 0,
        };
        dayCurrent.totalPaise += amount;
        dayCurrent.count += 1;
        dailyMap.set(row.billDate, dayCurrent);
      }
    }

    const categoryKey = row.category.trim() || "Uncategorized";
    const catCurrent = categoryMap.get(categoryKey) ?? {
      totalPaise: 0,
      count: 0,
    };
    catCurrent.totalPaise += amount;
    catCurrent.count += 1;
    categoryMap.set(categoryKey, catCurrent);

    const vendorKey = row.vendorName?.trim() || "Unspecified / Cash";
    const vendorCurrent = vendorMap.get(vendorKey) ?? {
      totalPaise: 0,
      count: 0,
    };
    vendorCurrent.totalPaise += amount;
    vendorCurrent.count += 1;
    vendorMap.set(vendorKey, vendorCurrent);

    if (row.id) {
      approvedInRange.push({
        id: row.id,
        billDate: row.billDate,
        vendorName: row.vendorName?.trim() || null,
        category: categoryKey,
        amountPaise: amount,
      });
    }
  }

  const monthlyTrend: MonthlyTrendPoint[] = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, data]) => ({
      month,
      label: formatMonthLabel(month),
      totalPaise: data.totalPaise,
      count: data.count,
    }));

  let dailyTrend: DailyTrendPoint[] = [];
  if (useDailyTrend && from && to) {
    const filled: DailyTrendPoint[] = [];
    for (let i = 0; i < rangeDays; i += 1) {
      const dateStr = shiftIsoDate(from, i);
      const bucket = dailyMap.get(dateStr) ?? { totalPaise: 0, count: 0 };
      filled.push({
        date: dateStr,
        label: formatDayLabel(dateStr),
        totalPaise: bucket.totalPaise,
        count: bucket.count,
      });
    }
    dailyTrend = filled;
  } else {
    dailyTrend = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, data]) => ({
        date,
        label: formatDayLabel(date),
        totalPaise: data.totalPaise,
        count: data.count,
      }));
  }

  const sortedCategories: CategoryBreakdownPoint[] = Array.from(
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

  // Keep donut clean: top 5 categories + grouped "Other"
  let categoryBreakdown = sortedCategories;
  if (sortedCategories.length > 6) {
    const topFive = sortedCategories.slice(0, 5);
    const rest = sortedCategories.slice(5);
    const otherPaise = rest.reduce((acc, item) => acc + item.totalPaise, 0);
    const otherCount = rest.reduce((acc, item) => acc + item.count, 0);
    categoryBreakdown = [
      ...topFive,
      {
        category: "Other",
        totalPaise: otherPaise,
        count: otherCount,
        percentage:
          totalSpendPaise > 0
            ? Math.round((otherPaise / totalSpendPaise) * 1000) / 10
            : 0,
      },
    ];
  }

  const topVendors: TopVendorPoint[] = Array.from(vendorMap.entries())
    .map(([vendor, data]) => ({
      vendor,
      totalPaise: data.totalPaise,
      count: data.count,
      percentage:
        totalSpendPaise > 0
          ? Math.round((data.totalPaise / totalSpendPaise) * 1000) / 10
          : 0,
    }))
    .sort(
      (a, b) => b.totalPaise - a.totalPaise || a.vendor.localeCompare(b.vendor)
    )
    .slice(0, 5);

  const recentApproved = approvedInRange
    .sort((a, b) => (b.billDate ?? "").localeCompare(a.billDate ?? ""))
    .slice(0, 5);

  const hasPrevComparison = prevFrom !== null && prevTo !== null;
  const spendDeltaPct =
    hasPrevComparison && previousPeriodSpendPaise > 0
      ? Math.round(
          ((totalSpendPaise - previousPeriodSpendPaise) /
            previousPeriodSpendPaise) *
            1000
        ) / 10
      : null;

  return {
    totalSpendPaise,
    previousPeriodSpendPaise: hasPrevComparison ? previousPeriodSpendPaise : null,
    spendDeltaPct,
    approvedCount,
    averageBillPaise:
      approvedCount > 0 ? Math.round(totalSpendPaise / approvedCount) : 0,
    pendingCount,
    pendingAmountPaise,
    topCategory: sortedCategories[0] ?? null,
    useDailyTrend,
    dailyTrend,
    monthlyTrend,
    categoryBreakdown,
    topVendors,
    recentApproved,
    range: { from, to },
  };
}
