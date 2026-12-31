"use client";

import * as React from "react";
import Link from "next/link";
import {
  Camera,
  Receipt,
  CaretRight,
  Paperclip,
  ArrowCounterClockwise,
} from "@phosphor-icons/react";
import type { ExpenseStatus, UserRole } from "@/db/schema";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatInr } from "@/lib/money";

export interface MyBillItem {
  id: string;
  status: ExpenseStatus;
  hasBill: boolean;
  billDate: string | null;
  vendorName: string | null;
  amountPaise: number | null;
  category: string;
  notes: string;
  fileName: string | null;
  decisionReason: string | null;
  submittedAt: string;
}

export interface MyBillsListProps {
  bills: MyBillItem[];
  role: UserRole;
  totalCount: number;
  pageSize: number;
}

function formatDate(value: string): string {
  const parsed = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parsed);
}

export function MyBillsList({
  bills: initialBills,
  role,
  totalCount,
  pageSize,
}: MyBillsListProps) {
  const [bills, setBills] = React.useState<MyBillItem[]>(initialBills);
  const [page, setPage] = React.useState(1);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const hasMore = bills.length < totalCount;

  async function handleLoadMore() {
    setLoadingMore(true);
    setLoadError(null);
    const nextPage = page + 1;
    try {
      const res = await fetch(
        `/api/expenses?page=${nextPage}&limit=${pageSize}`
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(data.expenses)) {
        setLoadError(data.error ?? "Could not load more bills.");
        return;
      }
      const nextItems = (data.expenses as MyBillItem[]).map((item) => ({
        ...item,
        submittedAt:
          typeof item.submittedAt === "string"
            ? item.submittedAt
            : new Date(item.submittedAt).toISOString(),
      }));
      setBills((prev) => {
        const seen = new Set(prev.map((b) => b.id));
        return [...prev, ...nextItems.filter((b) => !seen.has(b.id))];
      });
      setPage(nextPage);
    } catch {
      setLoadError("Network error while loading more bills.");
    } finally {
      setLoadingMore(false);
    }
  }

  if (bills.length === 0) {
    return (
      <Card className="flex flex-col items-center justify-center gap-4 py-12 text-center">
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-surface-muted)] text-[var(--color-text-muted)]">
          <Receipt size={26} weight="regular" aria-hidden="true" />
        </span>
        <div className="flex flex-col gap-1 max-w-sm">
          <h2 className="text-xl text-[var(--color-text)]">No bills yet</h2>
          <p className="text-sm text-[var(--color-text-muted)]">
            Snap a receipt or record a no-bill expense to get started.
          </p>
        </div>
        <Link
          href="/submit"
          className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-[var(--radius-md)] bg-[var(--color-primary)] px-5 py-2.5 text-sm font-medium text-[var(--color-on-primary)] hover:opacity-90 transition-opacity"
        >
          <Camera size={18} weight="regular" aria-hidden="true" />
          Add your first bill
        </Link>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {bills.map((bill) => {
        const hideAmountForDirectorPending =
          role === "DIRECTOR" &&
          bill.hasBill &&
          (bill.status === "PENDING" || bill.status === "SENT_BACK");

        return (
          <Link
            key={bill.id}
            href={`/bills/${bill.id}`}
            className="block rounded-[var(--radius-lg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-ring)]"
          >
            <Card
              padded={false}
              className="p-4 sm:p-5 transition-colors hover:bg-[var(--color-surface-muted)]/60"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-semibold text-[var(--color-text)] truncate">
                      {bill.vendorName && !hideAmountForDirectorPending
                        ? bill.vendorName
                        : bill.category}
                    </span>
                    <StatusBadge status={bill.status} />
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--color-text-muted)]">
                    <span>{bill.category}</span>
                    <span>
                      {bill.billDate && !hideAmountForDirectorPending
                        ? formatDate(bill.billDate)
                        : formatDate(bill.submittedAt)}
                    </span>
                    {bill.hasBill ? (
                      <span className="inline-flex items-center gap-1">
                        <Paperclip size={14} aria-hidden="true" />
                        Bill attached
                      </span>
                    ) : (
                      <span>No bill</span>
                    )}
                  </div>

                  {bill.status === "SENT_BACK" && bill.decisionReason ? (
                    <p className="mt-1 inline-flex items-start gap-1.5 rounded-[var(--radius-sm)] bg-[var(--color-warning-bg)] px-2.5 py-1.5 text-sm text-[var(--color-warning)]">
                      <ArrowCounterClockwise
                        size={15}
                        weight="bold"
                        className="shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{bill.decisionReason}</span>
                    </p>
                  ) : null}

                  {bill.status === "REJECTED" && bill.decisionReason ? (
                    <p className="mt-1 text-sm text-[var(--color-danger)]">
                      Reason: {bill.decisionReason}
                    </p>
                  ) : null}

                  {bill.notes ? (
                    <p className="text-sm text-[var(--color-text-muted)] line-clamp-1">
                      {bill.notes}
                    </p>
                  ) : null}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-base font-semibold tabular-nums text-[var(--color-text)]">
                    {!hideAmountForDirectorPending && bill.amountPaise !== null
                      ? formatInr(bill.amountPaise)
                      : "Pending review"}
                  </span>
                  <CaretRight
                    size={18}
                    className="text-[var(--color-text-muted)]"
                    aria-hidden="true"
                  />
                </div>
              </div>
            </Card>
          </Link>
        );
      })}

      {loadError ? (
        <p role="alert" className="text-sm text-[var(--color-danger)] text-center">
          {loadError}
        </p>
      ) : null}

      {hasMore ? (
        <div className="flex flex-col items-center gap-2 pt-2">
          <p className="text-xs text-[var(--color-text-muted)] tabular-nums">
            Showing {bills.length} of {totalCount} bills
          </p>
          <Button
            type="button"
            variant="secondary"
            disabled={loadingMore}
            onClick={() => void handleLoadMore()}
          >
            {loadingMore ? "Loading…" : "Load more"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
