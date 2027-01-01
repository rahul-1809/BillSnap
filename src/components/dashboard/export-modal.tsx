"use client";

import * as React from "react";
import {
  DownloadSimple,
  FileXls,
  FileCsv,
  FileHtml,
  FileArchive,
  Warning,
  CheckCircle,
  X,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";

export interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  defaultFrom: string;
  defaultTo: string;
}

type ExportFormat = "xlsx" | "csv" | "html";

export function ExportModal({
  open,
  onClose,
  defaultFrom,
  defaultTo,
}: ExportModalProps) {
  const [from, setFrom] = React.useState(defaultFrom);
  const [to, setTo] = React.useState(defaultTo);
  const [format, setFormat] = React.useState<ExportFormat>("xlsx");
  const [includeFiles, setIncludeFiles] = React.useState(false);
  const [downloading, setDownloading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [warning, setWarning] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);

  const [prevOpen, setPrevOpen] = React.useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setFrom(defaultFrom);
      setTo(defaultTo);
      setError(null);
      setWarning(null);
      setDone(false);
    }
  }

  React.useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function handleDownload(e: React.FormEvent) {
    e.preventDefault();
    if (from && to && from > to) {
      setError("'From' date cannot be after 'To' date.");
      return;
    }

    setDownloading(true);
    setError(null);
    setWarning(null);
    setDone(false);

    try {
      const effectiveZip = format === "html" ? false : includeFiles;
      const params = new URLSearchParams();
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      params.set("format", format);
      params.set("includeFiles", String(effectiveZip));

      const res = await fetch(`/api/exports?${params.toString()}`, {
        cache: "no-store",
      });

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error || "Could not generate export.");
        return;
      }

      const missingHeader = res.headers.get("X-BillSnap-Missing-Files");
      const missingCount = missingHeader ? Number.parseInt(missingHeader, 10) : 0;

      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = /filename="([^"]+)"/.exec(disposition);
      const fileName =
        match?.[1] ||
        `billsnap-expenses.${effectiveZip ? "zip" : format}`;

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      if (missingCount > 0) {
        setWarning(
          `${missingCount} bill file${missingCount === 1 ? "" : "s"} could not be bundled. See MISSING_FILES.txt inside the ZIP.`
        );
      } else {
        setDone(true);
      }
    } catch {
      setError("Network error while downloading export.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-4 bg-[var(--color-primary)]/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] px-6 pt-6 pb-[max(1.75rem,calc(1.25rem+env(safe-area-inset-bottom)))] sm:p-7 shadow-[0_12px_40px_rgba(27,27,27,0.14)]">
        <div className="flex items-start justify-between gap-4 mb-6">
          <div className="flex flex-col gap-1">
            <h2
              id="export-modal-title"
              className="font-serif text-2xl leading-tight text-[var(--color-primary)]"
            >
              Export Approved Spend
            </h2>
            <p className="text-sm text-[var(--color-text-muted)]">
              Filtered by bill date · Approved records only
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-[var(--radius-md)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-muted)] cursor-pointer -mr-2 -mt-1"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleDownload} className="flex flex-col gap-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="export-from"
                className="text-sm font-medium text-[var(--color-text)]"
              >
                From
              </label>
              <input
                id="export-from"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="min-h-[46px] w-full rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3.5 text-sm text-[var(--color-text)]"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="export-to"
                className="text-sm font-medium text-[var(--color-text)]"
              >
                To
              </label>
              <input
                id="export-to"
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="min-h-[46px] w-full rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3.5 text-sm text-[var(--color-text)]"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-[var(--color-text)]">
              Format
            </span>
            <div
              className="grid grid-cols-3 gap-2.5"
              role="radiogroup"
              aria-label="Export format"
            >
              {(
                [
                  { id: "xlsx", label: "Excel", Icon: FileXls },
                  { id: "csv", label: "CSV", Icon: FileCsv },
                  { id: "html", label: "HTML", Icon: FileHtml },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = format === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setFormat(id)}
                    className={[
                      "min-h-[48px] flex items-center justify-center gap-1.5 rounded-[var(--radius-md)] border px-2.5 text-sm font-medium transition-colors cursor-pointer",
                      active
                        ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-on-primary)]"
                        : "border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-text)] hover:bg-[var(--color-surface-muted)]",
                    ].join(" ")}
                  >
                    <Icon size={18} aria-hidden="true" />
                    {label}
                  </button>
                );
              })}
            </div>
            {format === "html" ? (
              <p className="text-xs text-[var(--color-text-muted)]">
                Mobile-friendly report. Tap any bill link directly to open the photo or PDF without unzipping.
              </p>
            ) : null}
          </div>

          {format !== "html" ? (
            <label className="min-h-[48px] flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)]/60 px-3.5 py-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeFiles}
                onChange={(e) => setIncludeFiles(e.target.checked)}
                className="h-4 w-4 accent-[var(--color-teal)]"
              />
              <FileArchive
                size={18}
                className="text-[var(--color-text-muted)] shrink-0"
                aria-hidden="true"
              />
              <span className="text-sm text-[var(--color-text)]">
                Include bill files (.zip)
              </span>
            </label>
          ) : null}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--color-danger)]/30 bg-[var(--color-danger-bg)] px-3.5 py-2.5 text-sm text-[var(--color-danger)]"
            >
              <Warning size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {warning && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--color-warning)]/30 bg-[var(--color-warning-bg)] px-3.5 py-2.5 text-sm text-[var(--color-warning)]"
            >
              <Warning size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>{warning}</span>
            </div>
          )}

          {done && (
            <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-success)]/30 bg-[var(--color-success-bg)] px-3.5 py-2.5 text-sm text-[var(--color-success)]">
              <CheckCircle size={18} className="shrink-0" aria-hidden="true" />
              <span>Export downloaded.</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-5 mt-1 border-t border-[var(--color-border)]">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={downloading}>
              <DownloadSimple size={18} aria-hidden="true" />
              {downloading ? "Preparing…" : "Download"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
