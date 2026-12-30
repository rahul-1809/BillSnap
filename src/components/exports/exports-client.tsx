"use client";

import * as React from "react";
import {
  DownloadSimple,
  FileXls,
  FileCsv,
  FileZip,
  CalendarBlank,
  WarningCircle,
} from "@phosphor-icons/react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

function getMonthDateRange(yearMonth: string): { from: string; to: string } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  if (month < 1 || month > 12) return null;
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 0));
  return {
    from: start.toISOString().slice(0, 10),
    to: end.toISOString().slice(0, 10),
  };
}

function getCurrentMonthValue(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function ExportsClient() {
  const [selectedMonth, setSelectedMonth] = React.useState(getCurrentMonthValue);
  const initialRange = React.useMemo(
    () => getMonthDateRange(getCurrentMonthValue()) ?? { from: "", to: "" },
    []
  );
  const [from, setFrom] = React.useState(initialRange.from);
  const [to, setTo] = React.useState(initialRange.to);
  const [format, setFormat] = React.useState<"xlsx" | "csv">("xlsx");
  const [includeFiles, setIncludeFiles] = React.useState(false);
  const [downloading, setDownloading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [warningMsg, setWarningMsg] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  function handleMonthChange(value: string) {
    setSelectedMonth(value);
    setError(null);
    const range = getMonthDateRange(value);
    if (range) {
      setFrom(range.from);
      setTo(range.to);
    }
  }

  async function handleDownload(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setWarningMsg(null);
    setSuccessMsg(null);

    if (from && to && from > to) {
      setError("'From' date cannot be after 'To' date.");
      return;
    }

    setDownloading(true);
    try {
      const params = new URLSearchParams();
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      params.set("format", format);
      if (includeFiles) params.set("includeFiles", "true");

      const res = await fetch(`/api/exports?${params.toString()}`, {
        method: "GET",
      });

      if (!res.ok) {
        let message = "Could not generate export.";
        try {
          const data = await res.json();
          if (data?.error) message = data.error;
        } catch {
          // ignore non-JSON error
        }
        setError(message);
        return;
      }

      const blob = await res.blob();
      const missingCountRaw = res.headers.get("X-BillSnap-Missing-Files");
      const missingCount = missingCountRaw
        ? Number.parseInt(missingCountRaw, 10)
        : 0;
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = /filename="([^"]+)"/.exec(disposition);
      const fallbackExt = includeFiles ? "zip" : format;
      const filename = match?.[1] ?? `billsnap-expenses.${fallbackExt}`;

      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);

      if (Number.isFinite(missingCount) && missingCount > 0) {
        setWarningMsg(
          `${missingCount} bill ${missingCount === 1 ? "file" : "files"} could not be retrieved from storage. See MISSING_FILES.txt inside the downloaded ZIP.`
        );
      }

      setSuccessMsg(`Downloaded ${filename}`);
    } catch {
      setError("Network error while downloading export.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <form onSubmit={handleDownload} className="flex flex-col gap-6">
      <Card className="flex flex-col gap-6">
        {/* Period selection */}
        <section className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <CalendarBlank
              size={20}
              weight="regular"
              className="text-[var(--color-accent-strong)]"
              aria-hidden="true"
            />
            <h2 className="text-xl text-[var(--color-text)]">Date Range</h2>
          </div>
          <p className="text-sm text-[var(--color-text-muted)]">
            Exports include only <strong>Approved</strong> expenses filtered by
            bill date.
          </p>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="export-month"
                className="text-sm font-medium text-[var(--color-text)]"
              >
                Quick month picker
              </label>
              <input
                id="export-month"
                type="month"
                value={selectedMonth}
                onChange={(e) => handleMonthChange(e.target.value)}
                className="min-h-[44px] w-full rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3.5 text-base text-[var(--color-text)]"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="export-from"
                className="text-sm font-medium text-[var(--color-text)]"
              >
                From date
              </label>
              <input
                id="export-from"
                type="date"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setSelectedMonth("");
                }}
                className="min-h-[44px] w-full rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3.5 text-base text-[var(--color-text)]"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="export-to"
                className="text-sm font-medium text-[var(--color-text)]"
              >
                To date
              </label>
              <input
                id="export-to"
                type="date"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setSelectedMonth("");
                }}
                className="min-h-[44px] w-full rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3.5 text-base text-[var(--color-text)]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedMonth("");
                setFrom("");
                setTo("");
              }}
              className="min-h-[44px] rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3.5 text-sm font-medium text-[var(--color-text-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-text)] cursor-pointer"
            >
              Clear dates (export all approved)
            </button>
          </div>
        </section>

        <hr className="border-[var(--color-border)]" />

        {/* Format selection */}
        <section className="flex flex-col gap-3">
          <h2 className="text-xl text-[var(--color-text)]">File Format</h2>
          <div
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            role="radiogroup"
            aria-label="Export file format"
          >
            <button
              type="button"
              role="radio"
              aria-checked={format === "xlsx"}
              onClick={() => setFormat("xlsx")}
              className={[
                "flex items-start gap-3 rounded-[var(--radius-md)] border p-4 text-left transition-colors min-h-[68px] cursor-pointer",
                format === "xlsx"
                  ? "border-[var(--color-teal)] bg-[var(--color-success-bg)] text-[var(--color-text)]"
                  : "border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-text)] hover:bg-[var(--color-surface-muted)]",
              ].join(" ")}
            >
              <FileXls
                size={24}
                weight={format === "xlsx" ? "fill" : "regular"}
                className="mt-0.5 shrink-0 text-[var(--color-teal)]"
                aria-hidden="true"
              />
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-semibold">
                  Excel Spreadsheet (.xlsx)
                </span>
                <span className="text-xs text-[var(--color-text-muted)]">
                  Formatted headers and INR currency column
                </span>
              </div>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={format === "csv"}
              onClick={() => setFormat("csv")}
              className={[
                "flex items-start gap-3 rounded-[var(--radius-md)] border p-4 text-left transition-colors min-h-[68px] cursor-pointer",
                format === "csv"
                  ? "border-[var(--color-teal)] bg-[var(--color-success-bg)] text-[var(--color-text)]"
                  : "border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-text)] hover:bg-[var(--color-surface-muted)]",
              ].join(" ")}
            >
              <FileCsv
                size={24}
                weight={format === "csv" ? "fill" : "regular"}
                className="mt-0.5 shrink-0 text-[var(--color-teal)]"
                aria-hidden="true"
              />
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-semibold">CSV File (.csv)</span>
                <span className="text-xs text-[var(--color-text-muted)]">
                  Lightweight text format for Tally or accounting tools
                </span>
              </div>
            </button>
          </div>
        </section>

        <hr className="border-[var(--color-border)]" />

        {/* Include bill files */}
        <section>
          <label
            htmlFor="include-bill-files"
            className="flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] p-4 cursor-pointer min-h-[60px]"
          >
            <input
              id="include-bill-files"
              type="checkbox"
              checked={includeFiles}
              onChange={(e) => setIncludeFiles(e.target.checked)}
              className="mt-1 h-5 w-5 shrink-0 rounded accent-[var(--color-teal)] cursor-pointer"
            />
            <div className="flex flex-col gap-0.5">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--color-text)]">
                <FileZip size={18} aria-hidden="true" />
                Include bill files (.zip)
              </span>
              <span className="text-xs text-[var(--color-text-muted)]">
                Bundles your {format === "xlsx" ? "Excel" : "CSV"} report with a{" "}
                <code className="rounded bg-[var(--color-surface)] px-1 py-0.5 text-xs">
                  bills/
                </code>{" "}
                folder containing uploaded photos and PDFs referenced in the{" "}
                <strong>Bill File</strong> column.
              </span>
            </div>
          </label>
        </section>

        {error ? (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-danger)] bg-[var(--color-danger-bg)] px-4 py-3 text-sm font-medium text-[var(--color-danger)]"
          >
            <WarningCircle size={18} aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        {warningMsg ? (
          <div
            role="status"
            className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-warning)] bg-[var(--color-warning-bg)] px-4 py-3 text-sm font-medium text-[var(--color-warning)]"
          >
            <WarningCircle size={18} className="shrink-0" aria-hidden="true" />
            <span>{warningMsg}</span>
          </div>
        ) : null}

        {successMsg ? (
          <p
            role="status"
            className="rounded-[var(--radius-md)] border border-[var(--color-teal)] bg-[var(--color-success-bg)] px-4 py-3 text-sm font-medium text-[var(--color-success)]"
          >
            {successMsg}
          </p>
        ) : null}

        <div className="pt-1">
          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={downloading}
          >
            <DownloadSimple size={20} weight="bold" aria-hidden="true" />
            {downloading
              ? "Preparing download…"
              : includeFiles
                ? `Download ${format.toUpperCase()} + Bill Files (.zip)`
                : `Download ${format.toUpperCase()} Report`}
          </Button>
        </div>
      </Card>
    </form>
  );
}
