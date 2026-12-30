"use client";

import * as React from "react";
import Link from "next/link";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import {
  CurrencyInr,
  CheckCircle,
  Clock,
  CalendarBlank,
  ArrowRight,
} from "@phosphor-icons/react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatInr } from "@/lib/money";
import type { DashboardMetrics } from "@/lib/dashboard";
import type { UserRole } from "@/db/schema";

/**
 * Brand-harmonized chart palette matching `design-system/billsnap/MASTER.md`
 * and `design-system/billsnap/pages/dashboard.md`:
 * teal, teal-light, accent, deep bronze, accent-strong, primary.
 */
const CHART_COLORS = {
  trendStroke: "#09515E",
  grid: "#EAEAEA",
  axisText: "#575856",
  categories: [
    "#09515E",
    "#148587",
    "#AA8453",
    "#50483B",
    "#8A683C",
    "#1B1B1B",
  ],
} as const;

type DatePreset = "this-month" | "last-3-months" | "all" | "custom";

function formatCompactInr(rupees: number): string {
  if (rupees >= 10000000) {
    return `₹${(rupees / 10000000).toFixed(1)}Cr`;
  }
  if (rupees >= 100000) {
    return `₹${(rupees / 100000).toFixed(1)}L`;
  }
  if (rupees >= 1000) {
    return `₹${Math.round(rupees / 1000)}k`;
  }
  return `₹${Math.round(rupees)}`;
}

function getMonthBounds(offsetMonthsFromNow = 0): { from: string; to: string } {
  const now = new Date();
  const start = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offsetMonthsFromNow, 1)
  );
  const end = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)
  );
  return {
    from: start.toISOString().slice(0, 10),
    to: end.toISOString().slice(0, 10),
  };
}

export interface SpendChartsProps {
  initialMetrics: DashboardMetrics;
  initialPreset: DatePreset;
  role: UserRole;
}

export function SpendCharts({
  initialMetrics,
  initialPreset,
  role,
}: SpendChartsProps) {
  const [metrics, setMetrics] = React.useState<DashboardMetrics>(initialMetrics);
  const [preset, setPreset] = React.useState<DatePreset>(initialPreset);
  const [from, setFrom] = React.useState<string>(initialMetrics.range.from ?? "");
  const [to, setTo] = React.useState<string>(initialMetrics.range.to ?? "");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const fetchMetrics = React.useCallback(
    async (nextFrom: string | null, nextTo: string | null) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (nextFrom) params.set("from", nextFrom);
        if (nextTo) params.set("to", nextTo);
        const query = params.toString();
        const res = await fetch(`/api/dashboard${query ? `?${query}` : ""}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data?.error || "Could not load dashboard metrics.");
          return;
        }
        setMetrics(data as DashboardMetrics);
      } catch {
        setError("Network error while loading dashboard metrics.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  function handlePreset(nextPreset: DatePreset) {
    setPreset(nextPreset);
    if (nextPreset === "this-month") {
      const bounds = getMonthBounds(0);
      setFrom(bounds.from);
      setTo(bounds.to);
      void fetchMetrics(bounds.from, bounds.to);
    } else if (nextPreset === "last-3-months") {
      const bounds = getMonthBounds(-2);
      setFrom(bounds.from);
      setTo(bounds.to);
      void fetchMetrics(bounds.from, bounds.to);
    } else if (nextPreset === "all") {
      setFrom("");
      setTo("");
      void fetchMetrics(null, null);
    }
  }

  function handleCustomApply(e: React.FormEvent) {
    e.preventDefault();
    if (from && to && from > to) {
      setError("'From' date cannot be after 'To' date.");
      return;
    }
    setPreset("custom");
    void fetchMetrics(from || null, to || null);
  }

  const trendData = React.useMemo(
    () =>
      metrics.monthlyTrend.map((point) => ({
        month: point.month,
        label: point.label,
        rupees: point.totalPaise / 100,
        totalPaise: point.totalPaise,
        count: point.count,
      })),
    [metrics.monthlyTrend]
  );

  const categoryData = React.useMemo(
    () =>
      metrics.categoryBreakdown.map((item, idx) => ({
        category: item.category,
        rupees: item.totalPaise / 100,
        totalPaise: item.totalPaise,
        count: item.count,
        percentage: item.percentage,
        fill: CHART_COLORS.categories[idx % CHART_COLORS.categories.length],
      })),
    [metrics.categoryBreakdown]
  );

  const categoryChartHeight = Math.max(240, categoryData.length * 46 + 32);

  return (
    <div className="flex flex-col gap-6">
      {/* Date range filter bar */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-col gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--color-text-muted)]">
              <CalendarBlank size={16} aria-hidden="true" />
              Date range (by bill date)
            </span>
            <div
              className="flex flex-wrap gap-2"
              role="group"
              aria-label="Date range presets"
            >
              {(
                [
                  { id: "this-month", label: "This month" },
                  { id: "last-3-months", label: "Last 3 months" },
                  { id: "all", label: "All time" },
                ] as const
              ).map((item) => {
                const active = preset === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handlePreset(item.id)}
                    aria-pressed={active}
                    className={[
                      "min-h-[44px] rounded-[var(--radius-full)] px-4 py-2 text-sm font-medium border transition-colors cursor-pointer",
                      active
                        ? "bg-[var(--color-primary)] text-[var(--color-on-primary)] border-[var(--color-primary)]"
                        : "bg-[var(--color-surface)] text-[var(--color-text)] border-[var(--color-border-strong)] hover:bg-[var(--color-surface-muted)]",
                    ].join(" ")}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <form
            onSubmit={handleCustomApply}
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <div className="flex flex-col gap-1">
              <label
                htmlFor="dashboard-from"
                className="text-xs font-medium text-[var(--color-text-muted)]"
              >
                From
              </label>
              <input
                id="dashboard-from"
                type="date"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setPreset("custom");
                }}
                className="min-h-[44px] rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label
                htmlFor="dashboard-to"
                className="text-xs font-medium text-[var(--color-text-muted)]"
              >
                To
              </label>
              <input
                id="dashboard-to"
                type="date"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setPreset("custom");
                }}
                className="min-h-[44px] rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
              />
            </div>
            <Button type="submit" variant="secondary" disabled={loading}>
              {loading ? "Loading…" : "Apply"}
            </Button>
          </form>
        </div>

        {error ? (
          <p
            role="alert"
            className="mt-3 text-sm font-medium text-[var(--color-danger)]"
          >
            {error}
          </p>
        ) : null}
      </Card>

      {/* Top row KPI cards */}
      <section
        aria-label="Key expense metrics"
        className="grid grid-cols-1 gap-4 md:grid-cols-3"
      >
        <Card className="border-t-2 border-t-[var(--color-accent)]">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1 min-w-0">
              <span className="text-sm font-medium text-[var(--color-text-muted)]">
                Total Spend
              </span>
              <span className="text-2xl sm:text-3xl font-semibold text-[var(--color-text)] tabular-nums truncate">
                {formatInr(metrics.totalSpendPaise)}
              </span>
              <span className="text-xs text-[var(--color-text-muted)]">
                Approved expenses in selected period
              </span>
            </div>
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-warning-bg)] text-[var(--color-accent-strong)]">
              <CurrencyInr size={22} weight="regular" aria-hidden="true" />
            </span>
          </div>
        </Card>

        <Card className="border-t-2 border-t-[var(--color-teal)]">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1 min-w-0">
              <span className="text-sm font-medium text-[var(--color-text-muted)]">
                Approved Bills
              </span>
              <span className="text-2xl sm:text-3xl font-semibold text-[var(--color-text)] tabular-nums">
                {metrics.approvedCount}
              </span>
              <span className="text-xs text-[var(--color-text-muted)]">
                Verified permanent records
              </span>
            </div>
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-success-bg)] text-[var(--color-teal)]">
              <CheckCircle size={22} weight="regular" aria-hidden="true" />
            </span>
          </div>
        </Card>

        <Card className="border-t-2 border-t-[var(--color-warning)]">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1 min-w-0">
              <span className="text-sm font-medium text-[var(--color-text-muted)]">
                Pending Company Bills
              </span>
              <span className="text-2xl sm:text-3xl font-semibold text-[var(--color-text)] tabular-nums">
                {metrics.pendingCount}
              </span>
              {role === "MANAGER" ? (
                <Link
                  href="/review"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-accent-strong)] hover:underline"
                >
                  Open review queue
                  <ArrowRight size={12} aria-hidden="true" />
                </Link>
              ) : (
                <span className="text-xs text-[var(--color-text-muted)]">
                  Awaiting review across company
                </span>
              )}
            </div>
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-warning-bg)] text-[var(--color-warning)]">
              <Clock size={22} weight="regular" aria-hidden="true" />
            </span>
          </div>
        </Card>
      </section>

      {/* Charts grid */}
      <div
        className={[
          "grid grid-cols-1 gap-6 lg:grid-cols-2 transition-opacity duration-150",
          loading ? "opacity-60" : "opacity-100",
        ].join(" ")}
      >
        {/* Monthly Trend */}
        <Card className="flex flex-col gap-4">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-xl text-[var(--color-text)]">Monthly Trend</h2>
            <p className="text-sm text-[var(--color-text-muted)]">
              Approved spend by bill month (INR)
            </p>
          </div>

          {trendData.length === 0 ? (
            <div className="flex min-h-[240px] flex-col items-center justify-center rounded-[var(--radius-md)] border border-dashed border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] p-6 text-center">
              <p className="text-sm font-medium text-[var(--color-text)]">
                No approved expenses in this range
              </p>
              <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                Try switching to Last 3 months or All time.
              </p>
            </div>
          ) : (
            <>
              <div className="h-[260px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={trendData}
                    margin={{ top: 10, right: 12, left: 0, bottom: 4 }}
                  >
                    <defs>
                      <linearGradient
                        id="granfordTealFill"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="5%"
                          stopColor={CHART_COLORS.trendStroke}
                          stopOpacity={0.2}
                        />
                        <stop
                          offset="95%"
                          stopColor={CHART_COLORS.trendStroke}
                          stopOpacity={0.02}
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={CHART_COLORS.grid}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 12, fill: CHART_COLORS.axisText }}
                      axisLine={{ stroke: CHART_COLORS.grid }}
                      tickLine={false}
                    />
                    <YAxis
                      width={60}
                      tickFormatter={(v: number) => formatCompactInr(v)}
                      tick={{ fontSize: 12, fill: CHART_COLORS.axisText }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(value) => [
                        formatInr(Math.round(Number(value ?? 0) * 100)),
                        "Approved Spend",
                      ]}
                      contentStyle={{
                        backgroundColor: "var(--color-surface)",
                        border: "1px solid var(--color-border-strong)",
                        borderRadius: "10px",
                        fontSize: "13px",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="rupees"
                      stroke={CHART_COLORS.trendStroke}
                      strokeWidth={2.5}
                      fill="url(#granfordTealFill)"
                      activeDot={{ r: 5, fill: CHART_COLORS.trendStroke }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              <table className="sr-only">
                <caption>Monthly approved spend summary</caption>
                <thead>
                  <tr>
                    <th scope="col">Month</th>
                    <th scope="col">Approved Bills</th>
                    <th scope="col">Total Spend</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.monthlyTrend.map((point) => (
                    <tr key={point.month}>
                      <td>{point.label}</td>
                      <td>{point.count}</td>
                      <td>{formatInr(point.totalPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </Card>

        {/* Category Breakdown */}
        <Card className="flex flex-col gap-4">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-xl text-[var(--color-text)]">
              Spend by Category
            </h2>
            <p className="text-sm text-[var(--color-text-muted)]">
              Breakdown across approved bills
            </p>
          </div>

          {categoryData.length === 0 ? (
            <div className="flex min-h-[240px] flex-col items-center justify-center rounded-[var(--radius-md)] border border-dashed border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] p-6 text-center">
              <p className="text-sm font-medium text-[var(--color-text)]">
                No category data yet
              </p>
              <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                Approved bills will appear grouped by category here.
              </p>
            </div>
          ) : (
            <>
              <div
                className="w-full min-w-0"
                style={{ height: `${categoryChartHeight}px` }}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={categoryData}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={CHART_COLORS.grid}
                      horizontal={false}
                    />
                    <XAxis
                      type="number"
                      tickFormatter={(v: number) => formatCompactInr(v)}
                      tick={{ fontSize: 12, fill: CHART_COLORS.axisText }}
                      axisLine={{ stroke: CHART_COLORS.grid }}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="category"
                      width={110}
                      tick={{ fontSize: 12, fill: CHART_COLORS.axisText }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(value) => [
                        formatInr(Math.round(Number(value ?? 0) * 100)),
                        "Total Spend",
                      ]}
                      contentStyle={{
                        backgroundColor: "var(--color-surface)",
                        border: "1px solid var(--color-border-strong)",
                        borderRadius: "10px",
                        fontSize: "13px",
                      }}
                    />
                    <Bar dataKey="rupees" radius={[0, 6, 6, 0]} maxBarSize={28}>
                      {categoryData.map((entry) => (
                        <Cell key={entry.category} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Accessible visible text breakdown alongside chart */}
              <ul
                aria-label="Category spend breakdown"
                className="flex flex-col divide-y divide-[var(--color-border)] border-t border-[var(--color-border)] pt-1"
              >
                {categoryData.map((item) => (
                  <li
                    key={item.category}
                    className="flex items-center justify-between gap-3 py-2.5 text-sm"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.fill }}
                        aria-hidden="true"
                      />
                      <span className="font-medium text-[var(--color-text)] truncate">
                        {item.category}
                      </span>
                      <span className="text-xs text-[var(--color-text-muted)] shrink-0">
                        ({item.count} {item.count === 1 ? "bill" : "bills"})
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 tabular-nums">
                      <span className="text-xs text-[var(--color-text-muted)]">
                        {item.percentage.toFixed(1)}%
                      </span>
                      <span className="font-medium text-[var(--color-text)]">
                        {formatInr(item.totalPaise)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
