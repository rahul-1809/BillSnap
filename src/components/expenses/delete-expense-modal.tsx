"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Trash, WarningCircle, X } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";

export interface DeleteExpenseModalProps {
  expenseId: string;
}

export function DeleteExpenseModal({ expenseId }: DeleteExpenseModalProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  React.useEffect(() => {
    if (!open) return;
    textareaRef.current?.focus();
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !submitting) {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, submitting]);

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed) {
      setError("Please provide a reason for deleting this record.");
      textareaRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/expenses/${expenseId}/delete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Could not delete this record.");
        setSubmitting(false);
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setError(null);
          setReason("");
          setOpen(true);
        }}
        className="border-[var(--color-danger)] text-[var(--color-danger)] hover:bg-[var(--color-danger-bg)]"
      >
        <Trash size={18} weight="regular" aria-hidden="true" />
        Delete record
      </Button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
        >
          <button
            type="button"
            aria-label="Close modal"
            disabled={submitting}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-[var(--color-primary)]/45 cursor-pointer"
          />
          <form
            onSubmit={handleConfirm}
            className="relative z-10 w-full max-w-md rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-[var(--shadow-subtle)] flex flex-col gap-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--color-danger-bg)] text-[var(--color-danger)] shrink-0">
                  <WarningCircle size={22} weight="fill" aria-hidden="true" />
                </span>
                <div>
                  <h2
                    id="delete-modal-title"
                    className="text-xl text-[var(--color-text)]"
                  >
                    Delete approved record
                  </h2>
                  <p className="text-sm text-[var(--color-text-muted)]">
                    This record will be soft-deleted and hidden from the dashboard and exports.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close"
                disabled={submitting}
                onClick={() => setOpen(false)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-muted)] cursor-pointer shrink-0"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="delete-reason"
                className="text-sm font-medium text-[var(--color-text)]"
              >
                Reason for deletion
                <span className="ml-0.5 text-[var(--color-danger)]" aria-hidden="true">
                  *
                </span>
              </label>
              <textarea
                ref={textareaRef}
                id="delete-reason"
                rows={3}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="e.g. Duplicate entry; replaced with corrected bill"
                aria-invalid={error ? "true" : undefined}
                aria-describedby={error ? "delete-reason-error" : undefined}
                className={[
                  "w-full rounded-[var(--radius-md)] border bg-[var(--color-surface)] px-3.5 py-2.5 text-base text-[var(--color-text)] placeholder:text-[var(--color-text-muted)]",
                  error
                    ? "border-[var(--color-danger)]"
                    : "border-[var(--color-border-strong)] hover:border-[var(--color-primary)]",
                ].join(" ")}
              />
              {error ? (
                <p
                  id="delete-reason-error"
                  role="alert"
                  className="text-sm font-medium text-[var(--color-danger)]"
                >
                  {error}
                </p>
              ) : null}
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <Button
                variant="secondary"
                disabled={submitting}
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="danger" disabled={submitting}>
                {submitting ? "Deleting..." : "Confirm delete"}
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
}
