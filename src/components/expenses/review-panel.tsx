"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle,
  ArrowCounterClockwise,
  XCircle,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toPaise } from "@/lib/money";

export interface ReviewPanelProps {
  expenseId: string;
  initialBillDate: string | null;
  initialVendorName: string | null;
  initialAmountPaise: number | null;
  initialCategory: string;
  initialNotes: string;
  categories: string[];
  aiSuggestedCategories: string[];
}

type ModalMode = "SEND_BACK" | "REJECT" | null;

export function ReviewPanel({
  expenseId,
  initialBillDate,
  initialVendorName,
  initialAmountPaise,
  initialCategory,
  initialNotes,
  categories,
  aiSuggestedCategories,
}: ReviewPanelProps) {
  const router = useRouter();

  const [billDate, setBillDate] = React.useState(initialBillDate ?? "");
  const [vendorName, setVendorName] = React.useState(initialVendorName ?? "");
  const [amountInput, setAmountInput] = React.useState(
    initialAmountPaise !== null && initialAmountPaise > 0
      ? (initialAmountPaise / 100).toFixed(2)
      : ""
  );
  const [category, setCategory] = React.useState(initialCategory);
  const [notes, setNotes] = React.useState(initialNotes);

  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [bannerError, setBannerError] = React.useState<string | null>(null);
  const [conflictMessage, setConflictMessage] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const [modalMode, setModalMode] = React.useState<ModalMode>(null);
  const [reason, setReason] = React.useState("");
  const [reasonError, setReasonError] = React.useState<string | null>(null);
  const reasonRef = React.useRef<HTMLTextAreaElement>(null);

  const suggestedSet = React.useMemo(
    () => new Set(aiSuggestedCategories.map((c) => c.trim().toLowerCase())),
    [aiSuggestedCategories]
  );

  const allCategoryOptions = React.useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const item of [...aiSuggestedCategories, ...categories]) {
      const key = item.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push(item.trim());
    }
    return list;
  }, [aiSuggestedCategories, categories]);

  React.useEffect(() => {
    if (!modalMode) return;
    reasonRef.current?.focus();
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !submitting) {
        setModalMode(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalMode, submitting]);

  const actionsDisabled = submitting || Boolean(conflictMessage);

  async function handleApprove() {
    setBannerError(null);
    const errors: Record<string, string> = {};

    if (!billDate.trim()) {
      errors.billDate = "Please choose a bill date.";
    }

    let amountPaise = 0;
    try {
      amountPaise = toPaise(amountInput, { requirePositive: true });
    } catch (err) {
      errors.amount =
        err instanceof Error ? err.message : "Enter a valid INR amount.";
    }

    if (!category.trim()) {
      errors.category = "Please select or enter a category.";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setBannerError("Please fix the highlighted fields before approving.");
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const res = await fetch(`/api/expenses/${expenseId}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "APPROVE",
          fields: {
            billDate: billDate.trim(),
            vendorName: vendorName.trim() || null,
            amountPaise,
            category: category.trim(),
            notes: notes.trim(),
          },
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 409) {
        setConflictMessage(
          data.error ?? "Already handled by another reviewer."
        );
        setSubmitting(false);
        return;
      }

      if (!res.ok) {
        setBannerError(data.error ?? "Could not approve this bill.");
        setSubmitting(false);
        return;
      }

      router.refresh();
    } catch {
      setBannerError("Network error. Please try again.");
      setSubmitting(false);
    }
  }

  async function handleReasonSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!modalMode) return;

    const trimmed = reason.trim();
    if (!trimmed) {
      setReasonError(
        modalMode === "SEND_BACK"
          ? "Please explain why this bill is being sent back."
          : "Please provide a reason for rejecting this bill."
      );
      reasonRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setReasonError(null);
    setBannerError(null);

    try {
      const res = await fetch(`/api/expenses/${expenseId}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: modalMode,
          reason: trimmed,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 409) {
        setModalMode(null);
        setConflictMessage(
          data.error ?? "Already handled by another reviewer."
        );
        setSubmitting(false);
        return;
      }

      if (!res.ok) {
        setReasonError(data.error ?? "Could not complete this action.");
        setSubmitting(false);
        return;
      }

      setModalMode(null);
      router.refresh();
    } catch {
      setReasonError("Network error. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-5 pb-24 lg:pb-0">
      {conflictMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-danger)]/30 bg-[var(--color-danger-bg)] px-4 py-3 text-sm font-medium text-[var(--color-danger)]"
        >
          <WarningCircle
            size={20}
            weight="fill"
            className="shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <span>{conflictMessage}</span>
        </div>
      ) : null}

      {bannerError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-danger)]/30 bg-[var(--color-danger-bg)] px-4 py-3 text-sm font-medium text-[var(--color-danger)]"
        >
          <WarningCircle
            size={20}
            weight="fill"
            className="shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <span>{bannerError}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          label="Bill date"
          type="date"
          required
          value={billDate}
          onChange={(e) => {
            setBillDate(e.target.value);
            if (fieldErrors.billDate) {
              setFieldErrors((prev) => ({ ...prev, billDate: "" }));
            }
          }}
          error={fieldErrors.billDate || undefined}
          disabled={actionsDisabled}
        />

        <Input
          label="Amount (INR)"
          type="text"
          inputMode="decimal"
          required
          placeholder="0.00"
          value={amountInput}
          onChange={(e) => {
            setAmountInput(e.target.value);
            if (fieldErrors.amount) {
              setFieldErrors((prev) => ({ ...prev, amount: "" }));
            }
          }}
          error={fieldErrors.amount || undefined}
          disabled={actionsDisabled}
        />
      </div>

      <Input
        label="Vendor name"
        type="text"
        placeholder="Optional for cash or no-bill fares"
        value={vendorName}
        onChange={(e) => setVendorName(e.target.value)}
        disabled={actionsDisabled}
      />

      <div className="flex flex-col gap-2">
        <Input
          label="Category"
          type="text"
          required
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            if (fieldErrors.category) {
              setFieldErrors((prev) => ({ ...prev, category: "" }));
            }
          }}
          error={fieldErrors.category || undefined}
          disabled={actionsDisabled}
        />
        {allCategoryOptions.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {allCategoryOptions.map((cat) => {
              const selected =
                category.trim().toLowerCase() === cat.toLowerCase();
              const isSuggested = suggestedSet.has(cat.toLowerCase());
              return (
                <button
                  key={cat}
                  type="button"
                  disabled={actionsDisabled}
                  onClick={() => {
                    setCategory(cat);
                    if (fieldErrors.category) {
                      setFieldErrors((prev) => ({ ...prev, category: "" }));
                    }
                  }}
                  className={[
                    "min-h-[44px] rounded-[var(--radius-full)] border px-3 py-1 text-sm font-medium transition-colors cursor-pointer disabled:opacity-50",
                    selected
                      ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-on-primary)]"
                      : isSuggested
                        ? "border-[var(--color-accent)] bg-[var(--color-warning-bg)] text-[var(--color-accent-strong)]"
                        : "border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-text)] hover:bg-[var(--color-surface-muted)]",
                  ].join(" ")}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="review-notes"
          className="text-sm font-medium text-[var(--color-text)]"
        >
          Notes
        </label>
        <textarea
          id="review-notes"
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          disabled={actionsDisabled}
          placeholder="Optional notes about this expense"
          className="w-full rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3.5 py-2.5 text-base text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] hover:border-[var(--color-primary)] disabled:bg-[var(--color-surface-muted)] disabled:text-[var(--color-text-muted)]"
        />
      </div>

      {/* Desktop decision bar */}
      <div className="hidden lg:flex flex-col gap-3 pt-4 border-t border-[var(--color-border)]">
        <div className="grid grid-cols-2 gap-3">
          <Button
            size="lg"
            fullWidth
            disabled={actionsDisabled}
            onClick={handleApprove}
            className="bg-[var(--color-success)] border-[var(--color-success)] text-[var(--color-on-primary)] hover:opacity-92"
          >
            <CheckCircle size={20} weight="bold" aria-hidden="true" />
            {submitting ? "Saving..." : "Approve"}
          </Button>

          <Button
            variant="secondary"
            size="lg"
            fullWidth
            disabled={actionsDisabled}
            onClick={() => {
              setReason("");
              setReasonError(null);
              setModalMode("SEND_BACK");
            }}
            className="border-[var(--color-warning)] text-[var(--color-warning)] hover:bg-[var(--color-warning-bg)]"
          >
            <ArrowCounterClockwise size={18} weight="bold" aria-hidden="true" />
            Send back
          </Button>
        </div>

        <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--color-border)]">
          <p className="text-xs text-[var(--color-text-muted)]">
            Invalid or duplicate bill?
          </p>
          <Button
            variant="secondary"
            disabled={actionsDisabled}
            onClick={() => {
              setReason("");
              setReasonError(null);
              setModalMode("REJECT");
            }}
            className="border-[var(--color-danger)]/50 text-[var(--color-danger)] hover:bg-[var(--color-danger-bg)] hover:border-[var(--color-danger)]"
          >
            <XCircle size={16} weight="bold" aria-hidden="true" />
            Reject permanently
          </Button>
        </div>
      </div>

      {/* Mobile sticky decision bar above bottom nav (64px / 4rem + safe area) */}
      <div className="lg:hidden fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 border-t border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 shadow-[var(--shadow-subtle)]">
        <div className="grid grid-cols-3 gap-2 max-w-lg mx-auto">
          <Button
            variant="secondary"
            disabled={actionsDisabled}
            onClick={() => {
              setReason("");
              setReasonError(null);
              setModalMode("REJECT");
            }}
            aria-label="Reject permanently"
            className="border-[var(--color-danger)] text-[var(--color-danger)] hover:bg-[var(--color-danger-bg)] px-2 text-xs sm:text-sm min-h-[48px]"
          >
            <XCircle size={18} weight="bold" aria-hidden="true" />
            <span>Reject</span>
          </Button>
          <Button
            variant="secondary"
            disabled={actionsDisabled}
            onClick={() => {
              setReason("");
              setReasonError(null);
              setModalMode("SEND_BACK");
            }}
            className="border-[var(--color-warning)] text-[var(--color-warning)] hover:bg-[var(--color-warning-bg)] px-2 text-xs sm:text-sm min-h-[48px]"
          >
            <ArrowCounterClockwise size={18} weight="bold" aria-hidden="true" />
            <span>Send back</span>
          </Button>
          <Button
            disabled={actionsDisabled}
            onClick={handleApprove}
            className="bg-[var(--color-success)] border-[var(--color-success)] text-[var(--color-on-primary)] hover:opacity-92 px-2 text-xs sm:text-sm min-h-[48px]"
          >
            <CheckCircle size={18} weight="bold" aria-hidden="true" />
            <span>{submitting ? "..." : "Approve"}</span>
          </Button>
        </div>
      </div>

      {/* Send back / Reject confirmation modal */}
      {modalMode ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="decision-modal-title"
        >
          <button
            type="button"
            aria-label="Close modal"
            disabled={submitting}
            onClick={() => setModalMode(null)}
            className="absolute inset-0 bg-[var(--color-primary)]/45 cursor-pointer"
          />
          <form
            onSubmit={handleReasonSubmit}
            className="relative z-10 w-full max-w-md rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-[var(--shadow-subtle)] flex flex-col gap-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="decision-modal-title"
                  className="text-xl text-[var(--color-text)]"
                >
                  {modalMode === "SEND_BACK"
                    ? "Send bill back"
                    : "Reject bill permanently"}
                </h2>
                <p className="text-sm text-[var(--color-text-muted)]">
                  {modalMode === "SEND_BACK"
                    ? "Tell the submitter what needs to be fixed or re-uploaded."
                    : "This closes the bill permanently. Explain why it is invalid or a duplicate."}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                disabled={submitting}
                onClick={() => setModalMode(null)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-muted)] cursor-pointer shrink-0"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="decision-reason"
                className="text-sm font-medium text-[var(--color-text)]"
              >
                Reason
                <span className="ml-0.5 text-[var(--color-danger)]" aria-hidden="true">
                  *
                </span>
              </label>
              <textarea
                ref={reasonRef}
                id="decision-reason"
                rows={3}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (reasonError) setReasonError(null);
                }}
                placeholder={
                  modalMode === "SEND_BACK"
                    ? "e.g. Photo is blurry; please retake showing the total"
                    : "e.g. Duplicate of bill approved on 12 Dec"
                }
                aria-invalid={reasonError ? "true" : undefined}
                aria-describedby={reasonError ? "decision-reason-error" : undefined}
                className={[
                  "w-full rounded-[var(--radius-md)] border bg-[var(--color-surface)] px-3.5 py-2.5 text-base text-[var(--color-text)] placeholder:text-[var(--color-text-muted)]",
                  reasonError
                    ? "border-[var(--color-danger)]"
                    : "border-[var(--color-border-strong)] hover:border-[var(--color-primary)]",
                ].join(" ")}
              />
              {reasonError ? (
                <p
                  id="decision-reason-error"
                  role="alert"
                  className="text-sm font-medium text-[var(--color-danger)]"
                >
                  {reasonError}
                </p>
              ) : null}
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <Button
                variant="secondary"
                disabled={submitting}
                onClick={() => setModalMode(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant={modalMode === "REJECT" ? "danger" : "accent"}
                disabled={submitting}
              >
                {submitting
                  ? "Saving..."
                  : modalMode === "SEND_BACK"
                    ? "Confirm send back"
                    : "Confirm reject"}
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
