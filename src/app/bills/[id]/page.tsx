import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import {
  ArrowLeft,
  ArrowSquareOut,
  FileText,
  Receipt,
  WarningCircle,
  Clock,
  CheckCircle,
  ArrowCounterClockwise,
  XCircle,
  Trash,
  Paperclip,
} from "@phosphor-icons/react/dist/ssr";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { categories, expenseAuditLogs, expenses, users } from "@/db/schema";
import type { AuditAction } from "@/db/schema";
import { canViewExpense } from "@/lib/expense-access";
import { NavShell } from "@/components/ui/nav-shell";
import { Card } from "@/components/ui/card";
import { RoleBadge, StatusBadge } from "@/components/ui/badge";
import { ReviewPanel } from "@/components/expenses/review-panel";
import { ResubmitForm } from "@/components/expenses/resubmit-form";
import { DeleteExpenseModal } from "@/components/expenses/delete-expense-modal";
import { formatInr } from "@/lib/money";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatDate(value: string | Date | null): string {
  if (!value) return "—";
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

function formatDateTime(value: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(value);
}

const AUDIT_LABELS: Record<AuditAction, string> = {
  SUBMITTED: "Submitted",
  RESUBMITTED: "Resubmitted",
  EDITED: "Edited",
  APPROVED: "Approved",
  SENT_BACK: "Sent back",
  REJECTED: "Rejected",
  DELETED: "Deleted",
};

const AUDIT_ICONS: Record<AuditAction, React.ElementType> = {
  SUBMITTED: Receipt,
  RESUBMITTED: ArrowCounterClockwise,
  EDITED: FileText,
  APPROVED: CheckCircle,
  SENT_BACK: ArrowCounterClockwise,
  REJECTED: XCircle,
  DELETED: Trash,
};

function formatChangeSummary(
  changes: Record<string, unknown>,
  hideFinancials: boolean
): string[] {
  if (hideFinancials) return [];
  const lines: string[] = [];
  for (const [key, value] of Object.entries(changes)) {
    if (key === "fileKey" || key === "status" || key === "hasBill") continue;
    if (
      value &&
      typeof value === "object" &&
      "before" in value &&
      "after" in value
    ) {
      const diff = value as { before: unknown; after: unknown };
      if (key === "amountPaise") {
        const beforeStr =
          typeof diff.before === "number" ? formatInr(diff.before) : "—";
        const afterStr =
          typeof diff.after === "number" ? formatInr(diff.after) : "—";
        lines.push(`Amount: ${beforeStr} → ${afterStr}`);
      } else if (key === "billDate") {
        lines.push(
          `Bill date: ${String(diff.before ?? "—")} → ${String(diff.after ?? "—")}`
        );
      } else if (key === "vendorName") {
        lines.push(
          `Vendor: ${String(diff.before ?? "—")} → ${String(diff.after ?? "—")}`
        );
      } else if (key === "category") {
        lines.push(
          `Category: ${String(diff.before ?? "—")} → ${String(diff.after ?? "—")}`
        );
      } else if (key === "fileName") {
        lines.push(
          `File replaced: ${String(diff.before ?? "—")} → ${String(diff.after ?? "—")}`
        );
      }
    }
  }
  return lines;
}

export default async function BillDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  const { id } = await params;
  if (!UUID_REGEX.test(id)) {
    notFound();
  }

  const [row] = await db
    .select({
      expense: expenses,
      submittedByName: users.name,
      submittedByRole: users.role,
    })
    .from(expenses)
    .innerJoin(users, eq(expenses.submittedById, users.id))
    .where(eq(expenses.id, id))
    .limit(1);

  if (!row) {
    notFound();
  }

  const exp = row.expense;

  const allowed = canViewExpense(
    {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      role: session.user.role,
    },
    {
      submittedById: exp.submittedById,
      submittedByRole: row.submittedByRole,
      reviewedById: exp.reviewedById,
      status: exp.status,
    }
  );

  if (!allowed) {
    return (
      <NavShell user={session.user}>
        <div className="mx-auto max-w-xl py-12">
          <Card className="flex flex-col items-center gap-4 text-center py-10">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-danger-bg)] text-[var(--color-danger)]">
              <WarningCircle size={26} weight="fill" aria-hidden="true" />
            </span>
            <h1 className="text-2xl text-[var(--color-text)]">Access denied</h1>
            <p className="text-sm text-[var(--color-text-muted)]">
              You do not have permission to view this bill record.
            </p>
            <Link
              href={session.user.role === "ASSISTANT" ? "/review" : "/bills"}
              className="inline-flex items-center gap-2 min-h-[44px] rounded-[var(--radius-md)] border border-[var(--color-border-strong)] px-4 py-2 text-sm font-medium text-[var(--color-text)] hover:bg-[var(--color-surface-muted)]"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              Go back
            </Link>
          </Card>
        </div>
      </NavShell>
    );
  }

  const canReview =
    exp.status === "PENDING" &&
    (session.user.role === "MANAGER" ||
      (session.user.role === "ASSISTANT" && row.submittedByRole === "DIRECTOR"));

  const canResubmit =
    exp.status === "SENT_BACK" && exp.submittedById === session.user.id;

  const canSoftDelete =
    session.user.role === "MANAGER" && exp.status === "APPROVED";

  const hideDirectorPendingFields =
    session.user.role === "DIRECTOR" &&
    exp.hasBill &&
    (exp.status === "PENDING" || exp.status === "SENT_BACK");

  const [categoryRows, auditRows, reviewerRow, deleterRow] = await Promise.all([
    canReview || canResubmit
      ? db
          .select({ name: categories.name })
          .from(categories)
          .orderBy(asc(categories.name))
      : Promise.resolve([]),
    db
      .select({
        id: expenseAuditLogs.id,
        action: expenseAuditLogs.action,
        changes: expenseAuditLogs.changes,
        reason: expenseAuditLogs.reason,
        createdAt: expenseAuditLogs.createdAt,
        actorName: users.name,
        actorRole: users.role,
      })
      .from(expenseAuditLogs)
      .innerJoin(users, eq(expenseAuditLogs.actorId, users.id))
      .where(eq(expenseAuditLogs.expenseId, exp.id))
      .orderBy(desc(expenseAuditLogs.createdAt)),
    exp.reviewedById
      ? db
          .select({ name: users.name })
          .from(users)
          .where(eq(users.id, exp.reviewedById))
          .limit(1)
      : Promise.resolve([]),
    exp.deletedById && session.user.role === "MANAGER"
      ? db
          .select({ name: users.name })
          .from(users)
          .where(eq(users.id, exp.deletedById))
          .limit(1)
      : Promise.resolve([]),
  ]);

  const categoryNames = categoryRows.map((c) => c.name);
  const reviewedByName = reviewerRow[0]?.name ?? null;
  const deletedByName = deleterRow[0]?.name ?? null;

  const fileUrl = `/api/expenses/${exp.id}/file`;
  const isPdf = exp.fileMimeType === "application/pdf";
  const isImage = Boolean(
    exp.fileMimeType && exp.fileMimeType.startsWith("image/")
  );

  const backHref = canReview
    ? "/review"
    : session.user.role === "ASSISTANT"
      ? exp.submittedById === session.user.id
        ? "/bills"
        : "/review"
      : exp.submittedById === session.user.id
        ? "/bills"
        : "/ledger";

  const backLabel =
    backHref === "/review"
      ? "Back to Review"
      : backHref === "/ledger"
        ? "Back to Ledger"
        : "Back to My Bills";

  return (
    <NavShell user={session.user} activeHref={backHref}>
      <div className="mx-auto max-w-6xl flex flex-col gap-5 pb-32 lg:pb-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-medium text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            {backLabel}
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={exp.status} />
            <RoleBadge role={row.submittedByRole} />
          </div>
        </div>

        {/* Desktop 50/50 split layout (pages/review.md) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 items-start">
          {/* Left column: Sticky private bill preview */}
          <div className="lg:sticky lg:top-24">
            <Card padded={false} className="overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-[var(--color-border)] px-4 py-3 bg-[var(--color-surface-muted)]/50">
                <div className="flex items-center gap-2 min-w-0">
                  <Paperclip
                    size={16}
                    className="text-[var(--color-text-muted)] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-sm font-medium text-[var(--color-text)] truncate">
                    {exp.hasBill && exp.fileName
                      ? exp.fileName
                      : "No bill attached"}
                  </span>
                </div>
                {exp.hasBill && exp.fileKey ? (
                  <a
                    href={fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 min-h-[44px] shrink-0 rounded-[var(--radius-sm)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-2.5 py-1 text-xs font-medium text-[var(--color-text)] hover:bg-[var(--color-surface-muted)]"
                  >
                    <ArrowSquareOut size={14} aria-hidden="true" />
                    Open full screen
                  </a>
                ) : null}
              </div>

              {exp.hasBill && exp.fileKey ? (
                <div className="bg-[var(--color-background)] flex items-center justify-center max-h-[360px] lg:max-h-[70vh] overflow-hidden">
                  {isPdf ? (
                    <iframe
                      src={fileUrl}
                      title={exp.fileName ?? "Bill PDF preview"}
                      className="w-full h-[360px] lg:h-[68vh] border-0"
                    />
                  ) : isImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={fileUrl}
                      alt={exp.fileName ?? "Bill photo"}
                      className="w-full max-h-[360px] lg:max-h-[70vh] object-contain"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-3 p-10 text-center">
                      <FileText
                        size={36}
                        className="text-[var(--color-text-muted)]"
                        aria-hidden="true"
                      />
                      <p className="text-sm text-[var(--color-text-muted)]">
                        Preview not available in browser.
                      </p>
                      <a
                        href={fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 min-h-[44px] rounded-[var(--radius-md)] bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-[var(--color-on-primary)]"
                      >
                        Open file
                      </a>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 py-14 px-6 text-center bg-[var(--color-surface-muted)]/30">
                  <Receipt
                    size={34}
                    className="text-[var(--color-text-muted)]"
                    aria-hidden="true"
                  />
                  <p className="text-sm font-medium text-[var(--color-text)]">
                    No-bill expense
                  </p>
                  {exp.noBillReason ? (
                    <p className="text-sm text-[var(--color-text-muted)] max-w-sm">
                      {exp.noBillReason}
                    </p>
                  ) : null}
                </div>
              )}
            </Card>
          </div>

          {/* Right column: Fields, actions, audit timeline */}
          <div className="flex flex-col gap-6 min-w-0">
            <Card className="flex flex-col gap-5">
              <div className="flex flex-col gap-1 border-b border-[var(--color-border)] pb-4">
                <h1 className="text-2xl sm:text-3xl text-[var(--color-text)]">
                  {hideDirectorPendingFields
                    ? exp.category
                    : exp.vendorName || exp.category}
                </h1>
                <p className="text-sm text-[var(--color-text-muted)]">
                  Submitted by{" "}
                  <span className="font-medium text-[var(--color-text)]">
                    {row.submittedByName}
                  </span>{" "}
                  on {formatDate(exp.submittedAt)}
                </p>
              </div>

              {exp.status === "REJECTED" && exp.decisionReason ? (
                <div
                  role="note"
                  className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-danger)]/25 bg-[var(--color-danger-bg)] px-4 py-3 text-sm text-[var(--color-danger)]"
                >
                  <XCircle
                    size={18}
                    weight="fill"
                    className="shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold">
                      Rejected{reviewedByName ? ` by ${reviewedByName}` : ""}
                    </p>
                    <p>{exp.decisionReason}</p>
                  </div>
                </div>
              ) : null}

              {exp.status === "DELETED" && exp.decisionReason ? (
                <div
                  role="note"
                  className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-danger)]/25 bg-[var(--color-danger-bg)] px-4 py-3 text-sm text-[var(--color-danger)]"
                >
                  <Trash
                    size={18}
                    weight="fill"
                    className="shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold">
                      Deleted{deletedByName ? ` by ${deletedByName}` : ""}
                    </p>
                    <p>{exp.decisionReason}</p>
                  </div>
                </div>
              ) : null}

              {canReview ? (
                <ReviewPanel
                  expenseId={exp.id}
                  initialBillDate={exp.billDate}
                  initialVendorName={exp.vendorName}
                  initialAmountPaise={exp.amountPaise}
                  initialCategory={exp.category}
                  initialNotes={exp.notes}
                  categories={categoryNames}
                  aiSuggestedCategories={exp.aiSuggestedCategories ?? []}
                />
              ) : canResubmit ? (
                <ResubmitForm
                  expenseId={exp.id}
                  role={session.user.role}
                  hasBill={exp.hasBill}
                  decisionReason={exp.decisionReason}
                  initialBillDate={
                    hideDirectorPendingFields ? null : exp.billDate
                  }
                  initialVendorName={
                    hideDirectorPendingFields ? null : exp.vendorName
                  }
                  initialAmountPaise={
                    hideDirectorPendingFields ? null : exp.amountPaise
                  }
                  initialCategory={exp.category}
                  initialNotes={exp.notes}
                  initialNoBillReason={exp.noBillReason}
                  initialFileName={exp.fileName}
                  categories={categoryNames}
                />
              ) : (
                <div className="flex flex-col gap-4">
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {!hideDirectorPendingFields ? (
                      <>
                        <div>
                          <dt className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-muted)]">
                            Amount
                          </dt>
                          <dd className="mt-1 text-xl font-semibold tabular-nums text-[var(--color-text)]">
                            {exp.amountPaise !== null
                              ? formatInr(exp.amountPaise)
                              : "—"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-muted)]">
                            Bill date
                          </dt>
                          <dd className="mt-1 text-base text-[var(--color-text)]">
                            {formatDate(exp.billDate)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-muted)]">
                            Vendor
                          </dt>
                          <dd className="mt-1 text-base text-[var(--color-text)]">
                            {exp.vendorName || "—"}
                          </dd>
                        </div>
                      </>
                    ) : null}

                    <div>
                      <dt className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-muted)]">
                        Category
                      </dt>
                      <dd className="mt-1 text-base text-[var(--color-text)]">
                        {exp.category}
                      </dd>
                    </div>

                    {reviewedByName ? (
                      <div>
                        <dt className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-muted)]">
                          Reviewed by
                        </dt>
                        <dd className="mt-1 text-base text-[var(--color-text)]">
                          {reviewedByName}
                          {exp.reviewedAt ? (
                            <span className="block text-xs text-[var(--color-text-muted)]">
                              {formatDateTime(exp.reviewedAt)}
                            </span>
                          ) : null}
                        </dd>
                      </div>
                    ) : null}

                    {exp.noBillReason ? (
                      <div className="sm:col-span-2">
                        <dt className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-muted)]">
                          No-bill reason
                        </dt>
                        <dd className="mt-1 text-base text-[var(--color-text)]">
                          {exp.noBillReason}
                        </dd>
                      </div>
                    ) : null}

                    {exp.notes ? (
                      <div className="sm:col-span-2">
                        <dt className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-muted)]">
                          Notes
                        </dt>
                        <dd className="mt-1 text-base text-[var(--color-text)] whitespace-pre-wrap">
                          {exp.notes}
                        </dd>
                      </div>
                    ) : null}
                  </dl>

                  {hideDirectorPendingFields ? (
                    <p className="rounded-[var(--radius-md)] bg-[var(--color-surface-muted)] px-3.5 py-2.5 text-sm text-[var(--color-text-muted)]">
                      Our finance team is verifying the bill date, vendor, and total amount.
                    </p>
                  ) : null}

                  {canSoftDelete ? (
                    <div className="pt-4 border-t border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs text-[var(--color-text-muted)]">
                        Approved records are read-only. To correct an error, delete and re-record.
                      </p>
                      <DeleteExpenseModal expenseId={exp.id} />
                    </div>
                  ) : null}
                </div>
              )}
            </Card>

            {/* Audit timeline */}
            <Card className="flex flex-col gap-4">
              <div className="flex items-center gap-2">
                <Clock
                  size={18}
                  className="text-[var(--color-text-muted)]"
                  aria-hidden="true"
                />
                <h2 className="text-xl text-[var(--color-text)]">Activity</h2>
              </div>

              {auditRows.length === 0 ? (
                <p className="text-sm text-[var(--color-text-muted)]">
                  No activity recorded yet.
                </p>
              ) : (
                <ol className="flex flex-col gap-3">
                  {auditRows.map((entry) => {
                    const Icon = AUDIT_ICONS[entry.action] ?? Clock;
                    const summaries = formatChangeSummary(
                      entry.changes,
                      hideDirectorPendingFields
                    );
                    return (
                      <li
                        key={entry.id}
                        className="flex items-start gap-3 border-b border-[var(--color-border)] pb-3 last:border-b-0 last:pb-0"
                      >
                        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-surface-muted)] text-[var(--color-text-muted)]">
                          <Icon size={15} aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                            <span className="text-sm font-medium text-[var(--color-text)]">
                              {AUDIT_LABELS[entry.action]} by {entry.actorName}
                            </span>
                            <span className="text-xs text-[var(--color-text-muted)]">
                              {formatDateTime(entry.createdAt)}
                            </span>
                          </div>
                          {entry.reason ? (
                            <p className="text-sm text-[var(--color-text-muted)]">
                              “{entry.reason}”
                            </p>
                          ) : null}
                          {summaries.length > 0 ? (
                            <ul className="mt-0.5 text-xs text-[var(--color-text-muted)] flex flex-col gap-0.5">
                              {summaries.map((line) => (
                                <li key={line}>{line}</li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </Card>
          </div>
        </div>
      </div>
    </NavShell>
  );
}
