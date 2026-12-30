import { describe, expect, it } from "vitest";
import {
  computeDashboardMetrics,
  type DashboardExpenseRow,
} from "@/lib/dashboard";

describe("computeDashboardMetrics", () => {
  const sampleRows: DashboardExpenseRow[] = [
    {
      status: "APPROVED",
      billDate: "2026-11-10",
      amountPaise: 120000,
      category: "Travel",
    },
    {
      status: "APPROVED",
      billDate: "2026-11-22",
      amountPaise: 80050,
      category: "Food",
    },
    {
      status: "APPROVED",
      billDate: "2026-12-05",
      amountPaise: 300000,
      category: "Travel",
    },
    {
      status: "PENDING",
      billDate: "2026-12-10",
      amountPaise: 50000,
      category: "Food",
    },
    {
      status: "PENDING",
      billDate: null,
      amountPaise: null,
      category: "Other",
    },
    {
      status: "SENT_BACK",
      billDate: "2026-12-02",
      amountPaise: 40000,
      category: "Rent",
    },
    {
      status: "REJECTED",
      billDate: "2026-12-03",
      amountPaise: 90000,
      category: "Entertainment",
    },
    {
      status: "DELETED",
      billDate: "2026-12-04",
      amountPaise: 75000,
      category: "EMI",
    },
  ];

  it("counts only APPROVED expenses for spend, trend, and category breakdown", () => {
    const result = computeDashboardMetrics(sampleRows);

    expect(result.totalSpendPaise).toBe(500050);
    expect(result.approvedCount).toBe(3);
    // Counts ALL company PENDING bills regardless of date or null fields
    expect(result.pendingCount).toBe(2);

    expect(result.monthlyTrend).toEqual([
      { month: "2026-11", label: "Nov 2026", totalPaise: 200050, count: 2 },
      { month: "2026-12", label: "Dec 2026", totalPaise: 300000, count: 1 },
    ]);

    expect(result.categoryBreakdown).toEqual([
      { category: "Travel", totalPaise: 420000, count: 2, percentage: 84 },
      { category: "Food", totalPaise: 80050, count: 1, percentage: 16 },
    ]);
  });

  it("filters APPROVED expenses by billDate range while keeping total company pendingCount", () => {
    const result = computeDashboardMetrics(sampleRows, {
      from: "2026-12-01",
      to: "2026-12-31",
    });

    expect(result.totalSpendPaise).toBe(300000);
    expect(result.approvedCount).toBe(1);
    expect(result.pendingCount).toBe(2);
    expect(result.monthlyTrend).toEqual([
      { month: "2026-12", label: "Dec 2026", totalPaise: 300000, count: 1 },
    ]);
    expect(result.categoryBreakdown).toEqual([
      { category: "Travel", totalPaise: 300000, count: 1, percentage: 100 },
    ]);
    expect(result.range).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });

  it("excludes approved rows with null billDate when a date range filter is active", () => {
    const rows: DashboardExpenseRow[] = [
      {
        status: "APPROVED",
        billDate: null,
        amountPaise: 15000,
        category: "Other",
      },
      {
        status: "APPROVED",
        billDate: "2026-12-15",
        amountPaise: 25000,
        category: "Food",
      },
    ];

    const filtered = computeDashboardMetrics(rows, { from: "2026-12-01" });
    expect(filtered.totalSpendPaise).toBe(25000);
    expect(filtered.approvedCount).toBe(1);
  });

  it("returns zeroed metrics cleanly when there are no expenses", () => {
    const result = computeDashboardMetrics([]);
    expect(result).toEqual({
      totalSpendPaise: 0,
      previousPeriodSpendPaise: null,
      spendDeltaPct: null,
      approvedCount: 0,
      averageBillPaise: 0,
      pendingCount: 0,
      pendingAmountPaise: 0,
      topCategory: null,
      useDailyTrend: false,
      dailyTrend: [],
      monthlyTrend: [],
      categoryBreakdown: [],
      topVendors: [],
      recentApproved: [],
      range: { from: null, to: null },
    });
  });

  it("computes previous period delta, pending amount, top vendors, daily trend, and recent approved", () => {
    const rows: DashboardExpenseRow[] = [
      {
        id: "prev-1",
        status: "APPROVED",
        billDate: "2026-11-15",
        amountPaise: 100000,
        vendorName: "Cafe Old",
        category: "Food",
      },
      {
        id: "curr-1",
        status: "APPROVED",
        billDate: "2026-12-05",
        amountPaise: 100000,
        vendorName: "Grand Cafe",
        category: "Food",
      },
      {
        id: "curr-2",
        status: "APPROVED",
        billDate: "2026-12-10",
        amountPaise: 50000,
        vendorName: "IndiGo",
        category: "Travel",
      },
      {
        id: "pend-1",
        status: "PENDING",
        billDate: null,
        amountPaise: null,
        aiAmountPaise: 25000,
        category: "Food",
      },
    ];

    const metrics = computeDashboardMetrics(rows, {
      from: "2026-12-01",
      to: "2026-12-30",
    });

    expect(metrics.totalSpendPaise).toBe(150000);
    expect(metrics.previousPeriodSpendPaise).toBe(100000);
    expect(metrics.spendDeltaPct).toBe(50);
    expect(metrics.averageBillPaise).toBe(75000);
    expect(metrics.pendingCount).toBe(1);
    expect(metrics.pendingAmountPaise).toBe(25000);
    expect(metrics.useDailyTrend).toBe(true);
    expect(metrics.dailyTrend).toHaveLength(30);
    expect(metrics.topCategory?.category).toBe("Food");
    expect(metrics.topVendors[0].vendor).toBe("Grand Cafe");
    expect(metrics.recentApproved.map((r) => r.id)).toEqual(["curr-2", "curr-1"]);
  });

  it("sorts categories descending by spend and monthly trend ascending by YYYY-MM", () => {
    const rows: DashboardExpenseRow[] = [
      {
        status: "APPROVED",
        billDate: "2026-12-01",
        amountPaise: 10000,
        category: "Food",
      },
      {
        status: "APPROVED",
        billDate: "2026-10-05",
        amountPaise: 50000,
        category: "Rent",
      },
      {
        status: "APPROVED",
        billDate: "2026-11-12",
        amountPaise: 30000,
        category: "EMI",
      },
    ];

    const result = computeDashboardMetrics(rows);
    expect(result.monthlyTrend.map((m) => m.month)).toEqual([
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
    expect(result.categoryBreakdown.map((c) => c.category)).toEqual([
      "Rent",
      "EMI",
      "Food",
    ]);
  });
});
