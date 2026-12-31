"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  MagnifyingGlass,
  Paperclip,
  CaretRight,
  Table,
  X,
} from "@phosphor-icons/react";
import type { ExpenseStatus, UserRole } from "@/db/schema";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatInr } from "@/lib/money";
import { useLiveRefresh } from "@/hooks/use-live-refresh";

export interface LedgerItem {
  id: string;
  status: ExpenseStatus;
  hasBill: boolean;
  billDate: string | null;
  vendorName: string | null;
  amountPaise: number | null;
  category: string;
  notes: string;
  submittedAt: string;
  submittedByName: string;
  submittedByRole: UserRole;
}

export interface LedgerPagination {
  page: number;
  limit: number;
  totalCount: number;
  totalPages: number;
  hasMore: boolean;
}

export interface LedgerClientProps {
  initialItems: LedgerItem[];
  initialPagination: LedgerPagination;
  categories: string[];
  role: UserRole;
}

const STATUS_FILTERS: Array<{ value: "" | ExpenseStatus; label: string }> = [
  { value: "", label: "All" },
  { value: "PENDING", label: "Pending" },
  { value: "APPROVED", label: "Approved" },
  { value: "SENT_BACK", label: "Sent back" },
  { value: "REJECTED", label: "Rejected" },
  { value: "DELETED", label: "Deleted" },
];

function formatDate(value: string | null): string {
  if (!value) return "—";
  const parsed = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parsed);
}

export function LedgerClient({
  initialItems,
  initialPagination,
  categories,
  role,
}: LedgerClientProps) {
  const router = useRouter();
  const isManager = role === "MANAGER";

  const [items, setItems] = React.useState<LedgerItem[]>(initialItems);
  const [pagination, setPagination] =
    React.useState<LedgerPagination>(initialPagination);
  const [page, setPage] = React.useState(initialPagination.page);
  const [status, setStatus] = React.useState<"" | ExpenseStatus>("");
  const [category, setCategory] = React.useState("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [q, setQ] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const isFirstRender = React.useRef(true);
  const prevFiltersKey = React.useRef("");

  const hasFilters = Boolean(status || category || from || to || q.trim());

  const [refreshTick, setRefreshTick] = React.useState(0);
  useLiveRefresh({
    intervalMs: 20_000,
    refreshRouter: false,
    onRefresh: () => setRefreshTick((t) => t + 1),
  });

  React.useEffect(() => {
    const filtersKey = `${status}|${category}|${from}|${to}|${q.trim()}`;
    if (isFirstRender.current) {
      isFirstRender.current = false;
      prevFiltersKey.current = filtersKey;
      return;
    }

    const filtersChanged = prevFiltersKey.current !== filtersKey;
    prevFiltersKey.current = filtersKey;
    const effectivePage = filtersChanged ? 1 : page;
    if (filtersChanged && page !== 1) {
      setPage(1);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      if (refreshTick === 0 || filtersChanged) setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (isManager && status) params.set("status", status);
        if (category) params.set("category", category);
        if (from) params.set("from", from);
        if (to) params.set("to", to);
        if (q.trim()) params.set("q", q.trim());
        params.set("page", String(effectivePage));
        params.set("limit", String(initialPagination.limit));

        const res = await fetch(`/api/ledger?${params.toString()}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.error ?? "Failed to load ledger entries.");
          setLoading(false);
          return;
        }
        setItems(Array.isArray(data.expenses) ? data.expenses : []);
        if (data.pagination) {
          setPagination(data.pagination as LedgerPagination);
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setError("Could not refresh ledger. Please try again.");
        }
      } finally {
        setLoading(false);
      }
    }, filtersChanged ? 200 : 0);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    status,
    category,
    from,
    to,
    q,
    page,
    refreshTick,
    isManager,
    initialPagination.limit,
  ]);

  function clearFilters() {
    setStatus("");
    setCategory("");
    setFrom("");
    setTo("");
    setQ("");
    setPage(1);
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Filters */}
      <Card className="flex flex-col gap-4">
        {isManager ? (
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Filter by status"
          >
            {STATUS_FILTERS.map((chip) => {
              const active = status === chip.value;
              return (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => setStatus(chip.value)}
                  className={[
                    "min-h-[44px] rounded-[var(--radius-full)] border px-3.5 py-1.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap",
                    active
                      ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-on-primary)]"
                      : "border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-text)] hover:bg-[var(--color-surface-muted)]",
                  ].join(" ")}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="ledger-search"
              className="text-sm font-medium text-[var(--color-text)]"
            >
              Search
            </label>
            <div className="relative flex items-center">
              <MagnifyingGlass
                size={18}
                aria-hidden="true"
                className="absolute left-3 text-[var(--color-text-muted)] pointer-events-none"
              />
              <input
                id="ledger-search"
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Vendor, category, or notes"
                className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] pl-10 pr-3 py-2 text-sm text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] hover:border-[var(--color-primary)]"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="ledger-category"
              className="text-sm font-medium text-[var(--color-text)]"
            >
              Category
            </label>
            <select
              id="ledger-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-text)] hover:border-[var(--color-primary)]"
            >
              <option value="">All categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="ledger-from"
              className="text-sm font-medium text-[var(--color-text)]"
            >
              From date
            </label>
            <input
              id="ledger-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-text)] hover:border-[var(--color-primary)]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="ledger-to"
              className="text-sm font-medium text-[var(--color-text)]"
            >
              To date
            </label>
            <input
              id="ledger-to"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="w-full min-h-[44px] rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-text)] hover:border-[var(--color-primary)]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[var(--color-text-muted)]">
          <span>
            {loading
              ? "Updating results..."
              : `${items.length} ${items.length === 1 ? "record" : "records"}`}
          </span>
          {hasFilters ? (
            <Button variant="ghost" onClick={clearFilters}>
              <X size={16} aria-hidden="true" />
              Clear filters
            </Button>
          ) : null}
        </div>
      </Card>

      {error ? (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-[var(--color-danger)]/30 bg-[var(--color-danger-bg)] px-4 py-3 text-sm font-medium text-[var(--color-danger)]"
        >
          {error}
        </div>
      ) : null}

      {items.length === 0 ? (
        <Card className="flex flex-col items-center justify-center gap-3 py-12 text-center">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-surface-muted)] text-[var(--color-text-muted)]">
            <Table size={26} aria-hidden="true" />
          </span>
          <div className="flex flex-col gap-1">
            <h2 className="text-xl text-[var(--color-text)]">
              No matching records
            </h2>
            <p className="text-sm text-[var(--color-text-muted)]">
              {hasFilters
                ? "Try adjusting or clearing your filters."
                : "Approved expenses will appear here once recorded."}
            </p>
          </div>
        </Card>
      ) : (
        <>
          {/* Desktop table */}
          <Card padded={false} className="hidden md:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-muted)]/60 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Vendor / Notes</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Submitted by</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-3 py-3 w-10">
                      <span className="sr-only">Open</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)] text-sm">
                  {items.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => router.push(`/bills/${item.id}`)}
                      className="cursor-pointer transition-colors hover:bg-[var(--color-surface-muted)]/50"
                    >
                      <td className="px-4 py-3.5 whitespace-nowrap text-[var(--color-text)]">
                        {formatDate(item.billDate ?? item.submittedAt)}
                      </td>
                      <td className="px-4 py-3.5 max-w-[260px]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-medium text-[var(--color-text)] truncate">
                            {item.vendorName || item.category}
                          </span>
                          {item.hasBill ? (
                            <Paperclip
                              size={14}
                              aria-label="Bill attached"
                              className="text-[var(--color-text-muted)] shrink-0"
                            />
                          ) : null}
                        </div>
                        {item.notes ? (
                          <p className="text-xs text-[var(--color-text-muted)] truncate">
                            {item.notes}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-[var(--color-text)]">
                        {item.category}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-[var(--color-text-muted)]">
                        {item.submittedByName}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-right font-semibold tabular-nums text-[var(--color-text)]">
                        {item.amountPaise !== null
                          ? formatInr(item.amountPaise)
                          : "—"}
                      </td>
                      <td className="px-3 py-3.5 text-right">
                        <Link
                          href={`/bills/${item.id}`}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`View ${item.vendorName || item.category}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-muted)]"
                        >
                          <CaretRight size={16} aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile stacked cards */}
          <div className="md:hidden flex flex-col gap-3">
            {items.map((item) => (
              <Link
                key={item.id}
                href={`/bills/${item.id}`}
                className="block rounded-[var(--radius-lg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-ring)]"
              >
                <Card
                  padded={false}
                  className="p-4 transition-colors hover:bg-[var(--color-surface-muted)]/60"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 flex flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-semibold text-[var(--color-text)] truncate">
                          {item.vendorName || item.category}
                        </span>
                        <StatusBadge status={item.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-sm text-[var(--color-text-muted)]">
                        <span>{item.category}</span>
                        <span>{formatDate(item.billDate ?? item.submittedAt)}</span>
                        <span>{item.submittedByName}</span>
                      </div>
                      {item.notes ? (
                        <p className="text-sm text-[var(--color-text-muted)] line-clamp-1">
                          {item.notes}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-base font-semibold tabular-nums text-[var(--color-text)]">
                        {item.amountPaise !== null
                          ? formatInr(item.amountPaise)
                          : "—"}
                      </span>
                      <CaretRight
                        size={16}
                        className="text-[var(--color-text-muted)]"
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
          {/* Pagination */}
          {pagination.totalPages > 1 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-sm text-[var(--color-text-muted)] tabular-nums">
                Showing{" "}
                <span className="font-medium text-[var(--color-text)]">
                  {(pagination.page - 1) * pagination.limit + 1}–
                  {Math.min(
                    pagination.page * pagination.limit,
                    pagination.totalCount
                  )}
                </span>{" "}
                of{" "}
                <span className="font-medium text-[var(--color-text)]">
                  {pagination.totalCount}
                </span>{" "}
                records
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={loading || pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <span className="px-2 text-sm text-[var(--color-text-muted)] tabular-nums">
                  Page {pagination.page} / {pagination.totalPages}
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={loading || !pagination.hasMore}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
