"use client";

import * as React from "react";
import Link from "next/link";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import {
  CurrencyInr,
  Clock,
  Tag,
  Receipt,
  DownloadSimple,
  ArrowRight,
  TrendUp,
  TrendDown,
  CalendarBlank,
  Storefront,
  Warning,
} from "@phosphor-icons/react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ExportModal } from "@/components/dashboard/export-modal";
import { useLiveRefresh } from "@/hooks/use-live-refresh";
import { formatInr } from "@/lib/money";
import type { DashboardMetrics } from "@/lib/dashboard";
import type { UserRole } from "@/db/schema";

/**
 * Brand-harmonized chart palette matching `design-system/billsnap/MASTER.md`:
 * deep teal, teal-light, antique gold, bronze, darkened gold, obsidian.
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
  if (rupees >= 10000000) return `₹${(rupees / 10000000).toFixed(1)}Cr`;
  if (rupees >= 100000) return `₹${(rupees / 100000).toFixed(1)}L`;
  if (rupees >= 1000) return `₹${Math.round(rupees / 1000)}k`;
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

function formatShortDate(isoDate: string | null): string {
  if (!isoDate) return "—";
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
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
  const [customOpen, setCustomOpen] = React.useState(false);
  const [exportOpen, setExportOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const customPopoverRef = React.useRef<HTMLDivElement>(null);
  const metricsCacheRef = React.useRef<Map<string, DashboardMetrics>>(
    new Map([
      [
        `${initialMetrics.range.from ?? ""}|${initialMetrics.range.to ?? ""}`,
        initialMetrics,
      ],
    ])
  );

  React.useEffect(() => {
    if (!customOpen) return;
    function onDocClick(e: MouseEvent) {
      if (
        customPopoverRef.current &&
        !customPopoverRef.current.contains(e.target as Node)
      ) {
        setCustomOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setCustomOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [customOpen]);

  const fetchMetrics = React.useCallback(
    async (
      nextFrom: string | null,
      nextTo: string | null,
      options?: { bypassCache?: boolean; silent?: boolean }
    ) => {
      const cacheKey = `${nextFrom ?? ""}|${nextTo ?? ""}`;
      if (!options?.bypassCache) {
        const cached = metricsCacheRef.current.get(cacheKey);
        if (cached) {
          setError(null);
          setMetrics(cached);
          return;
        }
      }

      if (!options?.silent) setLoading(true);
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
          if (!options?.silent) {
            setError(data?.error || "Could not load dashboard metrics.");
          }
          return;
        }
        const nextMetrics = data as DashboardMetrics;
        metricsCacheRef.current.set(cacheKey, nextMetrics);
        setMetrics(nextMetrics);
      } catch {
        if (!options?.silent) {
          setError("Network error while loading dashboard metrics.");
        }
      } finally {
        if (!options?.silent) setLoading(false);
      }
    },
    []
  );

  // Auto-refresh live data on tab focus, PWA resume, reconnect, and every 20s while visible
  useLiveRefresh({
    intervalMs: 20_000,
    refreshRouter: false,
    onRefresh: () => {
      void fetchMetrics(from || null, to || null, {
        bypassCache: true,
        silent: true,
      });
    },
  });

  function handlePreset(nextPreset: "this-month" | "last-3-months" | "all") {
    setCustomOpen(false);
    setPreset(nextPreset);
    if (nextPreset === "all") {
      setFrom("");
      setTo("");
      void fetchMetrics(null, null);
      return;
    }
    const bounds = getMonthBounds(nextPreset === "this-month" ? 0 : -2);
    setFrom(bounds.from);
    setTo(bounds.to);
    void fetchMetrics(bounds.from, bounds.to);
  }

  function handleCustomApply(e: React.FormEvent) {
    e.preventDefault();
    if (from && to && from > to) {
      setError("'From' date cannot be after 'To' date.");
      return;
    }
    setPreset("custom");
    setCustomOpen(false);
    void fetchMetrics(from || null, to || null);
  }

  const trendData = React.useMemo(() => {
    if (metrics.useDailyTrend) {
      return metrics.dailyTrend.map((point) => ({
        key: point.date,
        label: point.label,
        rupees: point.totalPaise / 100,
        totalPaise: point.totalPaise,
        count: point.count,
      }));
    }
    return metrics.monthlyTrend.map((point) => ({
      key: point.month,
      label: point.label,
      rupees: point.totalPaise / 100,
      totalPaise: point.totalPaise,
      count: point.count,
    }));
  }, [metrics.useDailyTrend, metrics.dailyTrend, metrics.monthlyTrend]);

  const categoryData = React.useMemo(
    () =>
      metrics.categoryBreakdown.map((item, idx) => ({
        ...item,
        rupees: item.totalPaise / 100,
        fill: CHART_COLORS.categories[idx % CHART_COLORS.categories.length],
      })),
    [metrics.categoryBreakdown]
  );

  const maxVendorPaise = metrics.topVendors[0]?.totalPaise ?? 0;

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      {/* Compact Header Row: mobile pairs Spend Overview + Export on Row 1, pills full width on Row 2; desktop is one single row */}
      <header className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-serif text-3xl tracking-tight text-[var(--color-primary)]">
            Spend Overview
          </h1>
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="lg:hidden min-h-[42px] inline-flex items-center gap-1.5 rounded-[var(--radius-full)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3.5 text-sm font-medium text-[var(--color-primary)] hover:bg-[var(--color-surface-muted)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <DownloadSimple size={16} aria-hidden="true" />
            Export
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="flex flex-1 lg:flex-none items-center justify-between lg:justify-start rounded-[var(--radius-full)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] p-1"
            role="group"
            aria-label="Dashboard date range"
          >
            <button
              type="button"
              onClick={() => handlePreset("this-month")}
              aria-pressed={preset === "this-month"}
              className={[
                "min-h-[38px] rounded-[var(--radius-full)] px-3 sm:px-3.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap",
                preset === "this-month"
                  ? "bg-[var(--color-primary)] text-[var(--color-on-primary)]"
                  : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]",
              ].join(" ")}
            >
              This Month
            </button>
            <button
              type="button"
              onClick={() => handlePreset("last-3-months")}
              aria-pressed={preset === "last-3-months"}
              className={[
                "min-h-[38px] rounded-[var(--radius-full)] px-3 sm:px-3.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap",
                preset === "last-3-months"
                  ? "bg-[var(--color-primary)] text-[var(--color-on-primary)]"
                  : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]",
              ].join(" ")}
            >
              3M
            </button>
            <button
              type="button"
              onClick={() => handlePreset("all")}
              aria-pressed={preset === "all"}
              className={[
                "min-h-[38px] rounded-[var(--radius-full)] px-3 sm:px-3.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap",
                preset === "all"
                  ? "bg-[var(--color-primary)] text-[var(--color-on-primary)]"
                  : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]",
              ].join(" ")}
            >
              All
            </button>

            <div className="relative" ref={customPopoverRef}>
              <button
                type="button"
                onClick={() => setCustomOpen((prev) => !prev)}
                aria-expanded={customOpen}
                aria-pressed={preset === "custom"}
                className={[
                  "min-h-[38px] inline-flex items-center gap-1.5 rounded-[var(--radius-full)] px-3 sm:px-3.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap",
                  preset === "custom"
                    ? "bg-[var(--color-primary)] text-[var(--color-on-primary)]"
                    : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]",
                ].join(" ")}
              >
                <CalendarBlank size={15} aria-hidden="true" />
                Custom
              </button>

              {customOpen && (
                <form
                  onSubmit={handleCustomApply}
                  className="absolute right-0 top-[calc(100%+8px)] z-40 w-[280px] rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-[0_12px_32px_rgba(27,27,27,0.12)] flex flex-col gap-3"
                >
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="dashboard-custom-from"
                      className="text-xs font-medium text-[var(--color-text-muted)]"
                    >
                      From
                    </label>
                    <input
                      id="dashboard-custom-from"
                      type="date"
                      value={from}
                      onChange={(e) => setFrom(e.target.value)}
                      className="min-h-[44px] rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="dashboard-custom-to"
                      className="text-xs font-medium text-[var(--color-text-muted)]"
                    >
                      To
                    </label>
                    <input
                      id="dashboard-custom-to"
                      type="date"
                      value={to}
                      onChange={(e) => setTo(e.target.value)}
                      className="min-h-[44px] rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-text)]"
                    />
                  </div>
                  <Button type="submit" disabled={loading}>
                    Apply Range
                  </Button>
                </form>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="hidden lg:inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-full)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-4 text-sm font-medium text-[var(--color-primary)] hover:bg-[var(--color-surface-muted)] transition-colors cursor-pointer whitespace-nowrap"
          >
            <DownloadSimple size={16} aria-hidden="true" />
            Export
          </button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-danger)]/30 bg-[var(--color-danger-bg)] px-4 py-3 text-sm text-[var(--color-danger)]"
        >
          <Warning size={18} className="shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Top Row: 4 Crisp Money-Verdict KPI Cards */}
      <section
        aria-label="Key spend metrics"
        className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 transition-opacity ${
          loading ? "opacity-60" : "opacity-100"
        }`}
      >
        {/* 1. Approved Spend */}
        <Card className="p-5 border-t-2 border-t-[var(--color-teal)] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-muted)]">
              Approved Spend
            </span>
            <CurrencyInr
              size={18}
              className="text-[var(--color-teal)]"
              aria-hidden="true"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-2xl font-semibold tracking-tight text-[var(--color-primary)] tabular-nums">
              {formatInr(metrics.totalSpendPaise)}
            </span>
            {metrics.spendDeltaPct !== null ? (
              <span
                className={[
                  "inline-flex items-center gap-1 self-start rounded-[var(--radius-full)] px-2 py-0.5 text-xs font-medium tabular-nums",
                  metrics.spendDeltaPct > 0
                    ? "bg-[var(--color-warning-bg)] text-[var(--color-warning)]"
                    : "bg-[var(--color-success-bg)] text-[var(--color-success)]",
                ].join(" ")}
              >
                {metrics.spendDeltaPct > 0 ? (
                  <TrendUp size={13} aria-hidden="true" />
                ) : (
                  <TrendDown size={13} aria-hidden="true" />
                )}
                {Math.abs(metrics.spendDeltaPct)}% vs prev
              </span>
            ) : (
              <span className="text-xs text-[var(--color-text-muted)]">
                {metrics.range.from && metrics.range.to
                  ? `${formatShortDate(metrics.range.from)} – ${formatShortDate(metrics.range.to)}`
                  : "All approved records"}
              </span>
            )}
          </div>
        </Card>

        {/* 2. Pending Cash-in-Flight */}
        <Card className="p-5 border-t-2 border-t-[var(--color-accent)] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-muted)]">
              Pending Review
            </span>
            <Clock
              size={18}
              className="text-[var(--color-warning)]"
              aria-hidden="true"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-2xl font-semibold tracking-tight text-[var(--color-primary)] tabular-nums">
              {metrics.pendingCount} bill{metrics.pendingCount === 1 ? "" : "s"}
            </span>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[var(--color-text-muted)] tabular-nums">
                {metrics.pendingAmountPaise > 0
                  ? `${formatInr(metrics.pendingAmountPaise)} waiting`
                  : "Company-wide queue"}
              </span>
              {role === "MANAGER" && metrics.pendingCount > 0 && (
                <Link
                  href="/review"
                  className="inline-flex items-center gap-0.5 text-xs font-medium text-[var(--color-warning)] hover:underline"
                >
                  Review
                  <ArrowRight size={12} aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>
        </Card>

        {/* 3. Top Category */}
        <Card className="p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-muted)]">
              Top Category
            </span>
            <Tag
              size={18}
              className="text-[var(--color-text-muted)]"
              aria-hidden="true"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-2xl font-semibold tracking-tight text-[var(--color-primary)] truncate">
              {metrics.topCategory ? metrics.topCategory.category : "—"}
            </span>
            <span className="text-xs text-[var(--color-text-muted)] tabular-nums">
              {metrics.topCategory
                ? `${formatInr(metrics.topCategory.totalPaise)} · ${metrics.topCategory.percentage}% of spend`
                : "No approved spend yet"}
            </span>
          </div>
        </Card>

        {/* 4. Avg. Bill Size */}
        <Card className="p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-muted)]">
              Avg. Bill Size
            </span>
            <Receipt
              size={18}
              className="text-[var(--color-text-muted)]"
              aria-hidden="true"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-2xl font-semibold tracking-tight text-[var(--color-primary)] tabular-nums">
              {formatInr(metrics.averageBillPaise)}
            </span>
            <span className="text-xs text-[var(--color-text-muted)] tabular-nums">
              {metrics.approvedCount} approved bill
              {metrics.approvedCount === 1 ? "" : "s"}
            </span>
          </div>
        </Card>
      </section>

      {/* Middle Row: Asymmetric 8 / 4 Money-in-Motion Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Spend Over Time (8 cols) */}
        <Card className="lg:col-span-8 p-5 sm:p-6 flex flex-col gap-4 min-w-0">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h2 className="font-serif text-xl text-[var(--color-primary)]">
                Spend Over Time
              </h2>
              <p className="text-xs text-[var(--color-text-muted)]">
                {metrics.useDailyTrend
                  ? "Daily approved outflow"
                  : "Monthly approved outflow"}
              </p>
            </div>
          </div>

          {trendData.length === 0 || metrics.totalSpendPaise === 0 ? (
            <div className="h-[240px] flex flex-col items-center justify-center rounded-[var(--radius-md)] border border-dashed border-[var(--color-border-strong)] bg-[var(--color-surface-muted)]/40 text-center px-4">
              <p className="text-sm font-medium text-[var(--color-text)]">
                No approved spend in this range
              </p>
              <p className="text-xs text-[var(--color-text-muted)] mt-1">
                Switch to 3M or approve pending bills to see the trend.
              </p>
            </div>
          ) : (
            <>
              <div className="h-[260px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={trendData}
                    margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="spendFlowFill" x1="0" y1="0" x2="0" y2="1">
                        <stop
                          offset="5%"
                          stopColor={CHART_COLORS.trendStroke}
                          stopOpacity={0.22}
                        />
                        <stop
                          offset="95%"
                          stopColor={CHART_COLORS.trendStroke}
                          stopOpacity={0.01}
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={CHART_COLORS.grid}
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: CHART_COLORS.axisText, fontSize: 11 }}
                      tickLine={false}
                      axisLine={{ stroke: CHART_COLORS.grid }}
                      minTickGap={24}
                    />
                    <YAxis
                      tickFormatter={(v: number) => formatCompactInr(v)}
                      tick={{ fill: CHART_COLORS.axisText, fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      width={58}
                    />
                    <Tooltip
                      formatter={(value: unknown) => [
                        formatInr(Math.round(Number(value ?? 0) * 100)),
                        "Approved Spend",
                      ]}
                      contentStyle={{
                        backgroundColor: "var(--color-surface)",
                        border: "1px solid var(--color-border)",
                        borderRadius: "10px",
                        fontSize: "13px",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="rupees"
                      stroke={CHART_COLORS.trendStroke}
                      strokeWidth={2.25}
                      fillOpacity={1}
                      fill="url(#spendFlowFill)"
                      activeDot={{ r: 5, fill: CHART_COLORS.trendStroke }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              <table className="sr-only">
                <caption>Spend over time summary</caption>
                <thead>
                  <tr>
                    <th>Period</th>
                    <th>Approved spend</th>
                    <th>Bills</th>
                  </tr>
                </thead>
                <tbody>
                  {trendData.map((row) => (
                    <tr key={row.key}>
                      <td>{row.label}</td>
                      <td>{formatInr(row.totalPaise)}</td>
                      <td>{row.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </Card>

        {/* Category Mix Donut (4 cols) */}
        <Card className="lg:col-span-4 p-5 sm:p-6 flex flex-col gap-4 min-w-0">
          <div>
            <h2 className="font-serif text-xl text-[var(--color-primary)]">
              Category Mix
            </h2>
            <p className="text-xs text-[var(--color-text-muted)]">
              Top 5 categories + Other
            </p>
          </div>

          {categoryData.length === 0 ? (
            <div className="h-[240px] flex items-center justify-center rounded-[var(--radius-md)] border border-dashed border-[var(--color-border-strong)] bg-[var(--color-surface-muted)]/40 text-sm text-[var(--color-text-muted)]">
              No category data yet
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="relative h-[180px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryData}
                      dataKey="rupees"
                      nameKey="category"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={78}
                      paddingAngle={2}
                      strokeWidth={0}
                    >
                      {categoryData.map((entry) => (
                        <Cell key={entry.category} fill={entry.fill} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: unknown) => [
                        formatInr(Math.round(Number(value ?? 0) * 100)),
                        "Spend",
                      ]}
                      contentStyle={{
                        backgroundColor: "var(--color-surface)",
                        border: "1px solid var(--color-border)",
                        borderRadius: "10px",
                        fontSize: "13px",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[11px] uppercase tracking-wide text-[var(--color-text-muted)]">
                    Total
                  </span>
                  <span className="text-sm font-semibold text-[var(--color-primary)] tabular-nums">
                    {formatCompactInr(metrics.totalSpendPaise / 100)}
                  </span>
                </div>
              </div>

              <ul
                aria-label="Category spend breakdown"
                className="flex flex-col gap-2.5"
              >
                {categoryData.map((item) => (
                  <li key={item.category} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: item.fill }}
                          aria-hidden="true"
                        />
                        <span className="truncate font-medium text-[var(--color-text)]">
                          {item.category}
                        </span>
                      </span>
                      <span className="shrink-0 text-[var(--color-text-muted)] tabular-nums">
                        {formatInr(item.totalPaise)} · {item.percentage}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-surface-muted)]">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(item.percentage, 2)}%`,
                          backgroundColor: item.fill,
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      </section>

      {/* Bottom Row: Top Vendors (6 cols) & Recent Approved Spend (6 cols) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Top Vendors */}
        <Card className="lg:col-span-6 p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-xl text-[var(--color-primary)]">
                Top Vendors
              </h2>
              <p className="text-xs text-[var(--color-text-muted)]">
                Where most of the money goes
              </p>
            </div>
            <Storefront
              size={20}
              className="text-[var(--color-accent)]"
              aria-hidden="true"
            />
          </div>

          {metrics.topVendors.length === 0 ? (
            <p className="py-6 text-sm text-center text-[var(--color-text-muted)]">
              No approved vendor spend in this range.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {metrics.topVendors.map((vendor, index) => {
                const barWidth =
                  maxVendorPaise > 0
                    ? Math.round((vendor.totalPaise / maxVendorPaise) * 100)
                    : 0;
                return (
                  <li key={vendor.vendor} className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <span className="text-xs font-semibold text-[var(--color-text-muted)] w-4 tabular-nums">
                          {index + 1}
                        </span>
                        <span className="truncate font-medium text-[var(--color-text)]">
                          {vendor.vendor}
                        </span>
                        <span className="hidden sm:inline text-xs text-[var(--color-text-muted)]">
                          ({vendor.count})
                        </span>
                      </span>
                      <span className="shrink-0 font-semibold text-[var(--color-primary)] tabular-nums">
                        {formatInr(vendor.totalPaise)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-surface-muted)]">
                      <div
                        className="h-full rounded-full bg-[var(--color-accent)]"
                        style={{ width: `${Math.max(barWidth, 4)}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* Recent Approved Spend */}
        <Card className="lg:col-span-6 p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-xl text-[var(--color-primary)]">
                Recent Approved
              </h2>
              <p className="text-xs text-[var(--color-text-muted)]">
                Latest verified expenses
              </p>
            </div>
            <Link
              href="/ledger"
              className="inline-flex items-center gap-1 min-h-[44px] text-xs font-medium text-[var(--color-teal)] hover:underline whitespace-nowrap"
            >
              View full ledger
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          {metrics.recentApproved.length === 0 ? (
            <p className="py-6 text-sm text-center text-[var(--color-text-muted)]">
              No approved bills in this range yet.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--color-border)] -my-1">
              {metrics.recentApproved.map((item) => (
                <li key={item.id}>
                  <Link
                    href={`/bills/${item.id}`}
                    className="flex items-center justify-between gap-3 py-3 min-h-[52px] hover:bg-[var(--color-surface-muted)]/60 -mx-2 px-2 rounded-[var(--radius-md)] transition-colors"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="truncate text-sm font-medium text-[var(--color-text)]">
                        {item.vendorName || "Unspecified / Cash"}
                      </span>
                      <span className="text-xs text-[var(--color-text-muted)]">
                        {item.category} · {formatShortDate(item.billDate)}
                      </span>
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-[var(--color-primary)] tabular-nums">
                      {formatInr(item.amountPaise)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        defaultFrom={from}
        defaultTo={to}
      />
    </div>
  );
}
