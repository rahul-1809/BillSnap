import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, ne } from "drizzle-orm";
import {
  CaretRight,
  ClipboardText,
  Paperclip,
  CheckCircle,
} from "@phosphor-icons/react/dist/ssr";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { expenses, users } from "@/db/schema";
import { NavShell } from "@/components/ui/nav-shell";
import { Card } from "@/components/ui/card";
import { RoleBadge, StatusBadge } from "@/components/ui/badge";
import { formatInr } from "@/lib/money";

export const dynamic = "force-dynamic";

function formatShortDate(value: string | Date): string {
  const parsed =
    typeof value === "string"
      ? new Date(value.length === 10 ? `${value}T00:00:00` : value)
      : value;
  if (Number.isNaN(parsed.getTime())) return String(value);
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parsed);
}

export default async function ReviewPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  if (session.user.role === "DIRECTOR") {
    redirect("/dashboard");
  }

  const isManager = session.user.role === "MANAGER";

  const pendingConditions = isManager
    ? eq(expenses.status, "PENDING")
    : and(eq(expenses.status, "PENDING"), eq(users.role, "DIRECTOR"));

  const pendingRows = await db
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
    .where(pendingConditions)
    .orderBy(desc(expenses.submittedAt));

  // For Assistants: read-only section of Director bills they already reviewed
  const reviewedRows = !isManager
    ? await db
        .select({
          id: expenses.id,
          status: expenses.status,
          hasBill: expenses.hasBill,
          billDate: expenses.billDate,
          vendorName: expenses.vendorName,
          amountPaise: expenses.amountPaise,
          category: expenses.category,
          reviewedAt: expenses.reviewedAt,
          submittedByName: users.name,
          submittedByRole: users.role,
        })
        .from(expenses)
        .innerJoin(users, eq(expenses.submittedById, users.id))
        .where(
          and(
            eq(expenses.reviewedById, session.user.id),
            eq(users.role, "DIRECTOR"),
            ne(expenses.status, "PENDING"),
            ne(expenses.status, "DELETED")
          )
        )
        .orderBy(desc(expenses.reviewedAt))
        .limit(50)
    : [];

  return (
    <NavShell user={session.user}>
      <div className="mx-auto max-w-4xl flex flex-col gap-6">
        <header className="flex flex-col gap-1">
          <h1 className="text-3xl tracking-tight text-[var(--color-text)]">
            Review Queue
          </h1>
          <p className="text-sm sm:text-base text-[var(--color-text-muted)]">
            {isManager
              ? "Review and verify all pending bills from the Director and Assistants."
              : "Review pending bills submitted by the Director. First reviewer wins."}
          </p>
        </header>

        <section className="flex flex-col gap-3" aria-labelledby="pending-heading">
          <div className="flex items-center justify-between gap-2">
            <h2
              id="pending-heading"
              className="text-2xl text-[var(--color-text)]"
            >
              Pending review ({pendingRows.length})
            </h2>
          </div>

          {pendingRows.length === 0 ? (
            <Card className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-success-bg)] text-[var(--color-success)]">
                <CheckCircle size={26} weight="fill" aria-hidden="true" />
              </span>
              <div className="flex flex-col gap-1">
                <h3 className="text-lg font-medium text-[var(--color-text)]">
                  All caught up
                </h3>
                <p className="text-sm text-[var(--color-text-muted)]">
                  There are no pending bills waiting for review right now.
                </p>
              </div>
            </Card>
          ) : (
            <div className="flex flex-col gap-3">
              {pendingRows.map((row) => (
                <Link
                  key={row.id}
                  href={`/bills/${row.id}`}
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
                            {row.vendorName || row.category}
                          </span>
                          <StatusBadge status={row.status} />
                          <RoleBadge role={row.submittedByRole} />
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--color-text-muted)]">
                          <span>{row.submittedByName}</span>
                          <span>{row.category}</span>
                          <span>
                            {row.billDate
                              ? formatShortDate(row.billDate)
                              : `Submitted ${formatShortDate(row.submittedAt)}`}
                          </span>
                          {row.hasBill ? (
                            <span className="inline-flex items-center gap-1">
                              <Paperclip size={14} aria-hidden="true" />
                              Bill attached
                            </span>
                          ) : (
                            <span>No bill</span>
                          )}
                        </div>

                        {row.notes ? (
                          <p className="text-sm text-[var(--color-text-muted)] line-clamp-1">
                            {row.notes}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-base font-semibold tabular-nums text-[var(--color-text)]">
                          {row.amountPaise !== null
                            ? formatInr(row.amountPaise)
                            : "Needs entry"}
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
              ))}
            </div>
          )}
        </section>

        {!isManager ? (
          <section
            className="flex flex-col gap-3 pt-2 border-t border-[var(--color-border)]"
            aria-labelledby="reviewed-heading"
          >
            <div className="flex items-center gap-2">
              <ClipboardText
                size={20}
                className="text-[var(--color-text-muted)]"
                aria-hidden="true"
              />
              <h2
                id="reviewed-heading"
                className="text-2xl text-[var(--color-text)]"
              >
                Previously reviewed by you ({reviewedRows.length})
              </h2>
            </div>

            {reviewedRows.length === 0 ? (
              <Card>
                <p className="text-sm text-[var(--color-text-muted)]">
                  Director bills you approve, send back, or reject will appear here as read-only records.
                </p>
              </Card>
            ) : (
              <div className="flex flex-col gap-3">
                {reviewedRows.map((row) => (
                  <Link
                    key={row.id}
                    href={`/bills/${row.id}`}
                    className="block rounded-[var(--radius-lg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-ring)]"
                  >
                    <Card
                      padded={false}
                      className="p-4 sm:p-5 transition-colors hover:bg-[var(--color-surface-muted)]/60"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 flex flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-base font-semibold text-[var(--color-text)] truncate">
                              {row.vendorName || row.category}
                            </span>
                            <StatusBadge status={row.status} />
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--color-text-muted)]">
                            <span>{row.submittedByName}</span>
                            <span>{row.category}</span>
                            {row.reviewedAt ? (
                              <span>
                                Reviewed {formatShortDate(row.reviewedAt)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-base font-semibold tabular-nums text-[var(--color-text)]">
                            {row.amountPaise !== null
                              ? formatInr(row.amountPaise)
                              : "—"}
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
                ))}
              </div>
            )}
          </section>
        ) : null}
      </div>
    </NavShell>
  );
}
