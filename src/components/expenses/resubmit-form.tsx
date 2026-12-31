"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  CheckCircle,
  ArrowCounterClockwise,
  Sparkle,
  WarningCircle,
} from "@phosphor-icons/react";
import type { AiStatus, UserRole } from "@/db/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toPaise } from "@/lib/money";
import { compressBillImage } from "@/lib/compress-image";

export interface ResubmitFormProps {
  expenseId: string;
  role: UserRole;
  hasBill: boolean;
  decisionReason: string | null;
  initialBillDate: string | null;
  initialVendorName: string | null;
  initialAmountPaise: number | null;
  initialCategory: string;
  initialNotes: string;
  initialNoBillReason: string | null;
  initialFileName: string | null;
  categories: string[];
}

interface UploadedFileMeta {
  fileKey: string;
  fileName: string;
  fileMimeType: string;
  fileSizeBytes: number;
}

interface AiMeta {
  aiStatus: AiStatus;
  aiBillDate: string | null;
  aiVendorName: string | null;
  aiAmountPaise: number | null;
  aiSuggestedCategories: string[];
  aiError: string | null;
}

export function ResubmitForm({
  expenseId,
  role,
  hasBill,
  decisionReason,
  initialBillDate,
  initialVendorName,
  initialAmountPaise,
  initialCategory,
  initialNotes,
  initialNoBillReason,
  initialFileName,
  categories,
}: ResubmitFormProps) {
  const router = useRouter();
  const isDirectorWithBill = role === "DIRECTOR" && hasBill;
  const isStaff = role !== "DIRECTOR";

  const [category, setCategory] = React.useState(initialCategory);
  const [notes, setNotes] = React.useState(initialNotes);
  const [billDate, setBillDate] = React.useState(initialBillDate ?? "");
  const [vendorName, setVendorName] = React.useState(initialVendorName ?? "");
  const [amountInput, setAmountInput] = React.useState(
    !isDirectorWithBill && initialAmountPaise !== null && initialAmountPaise > 0
      ? (initialAmountPaise / 100).toFixed(2)
      : ""
  );
  const [noBillReason, setNoBillReason] = React.useState(
    initialNoBillReason ?? ""
  );

  const [newFile, setNewFile] = React.useState<UploadedFileMeta | null>(null);
  const [aiMeta, setAiMeta] = React.useState<AiMeta | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [extracting, setExtracting] = React.useState(false);
  const [extractionFallback, setExtractionFallback] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError(null);
    setExtractionFallback(false);
    setUploading(true);

    try {
      const prepared = await compressBillImage(file);
      const formData = new FormData();
      formData.append("file", prepared);

      const uploadRes = await fetch("/api/expenses/upload", {
        method: "POST",
        body: formData,
      });
      const uploadData = await uploadRes.json().catch(() => ({}));
      if (!uploadRes.ok) {
        setUploadError(uploadData.error ?? "Failed to upload file.");
        setUploading(false);
        return;
      }

      const meta: UploadedFileMeta = {
        fileKey: uploadData.fileKey,
        fileName: uploadData.fileName,
        fileMimeType: uploadData.fileMimeType,
        fileSizeBytes: uploadData.fileSizeBytes,
      };
      setNewFile(meta);
      setUploading(false);

      // Re-run Gemini extraction on replaced file
      setExtracting(true);
      try {
        const extractRes = await fetch("/api/expenses/extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileKey: meta.fileKey,
            fileMimeType: meta.fileMimeType,
          }),
        });
        const extractData = await extractRes.json().catch(() => ({}));

        if (!extractRes.ok || extractData.aiStatus !== "SUCCESS") {
          setAiMeta({
            aiStatus: "FAILED",
            aiBillDate: null,
            aiVendorName: null,
            aiAmountPaise: null,
            aiSuggestedCategories: [],
            aiError: extractData.error ?? "Extraction failed",
          });
          if (role === "DIRECTOR") {
            setExtractionFallback(true);
          }
        } else {
          setAiMeta({
            aiStatus: "SUCCESS",
            aiBillDate: extractData.billDate ?? null,
            aiVendorName: extractData.vendorName ?? null,
            aiAmountPaise: extractData.amountPaise ?? null,
            aiSuggestedCategories: extractData.suggestedCategories ?? [],
            aiError: null,
          });
          if (isStaff) {
            if (extractData.billDate) setBillDate(extractData.billDate);
            if (extractData.vendorName) setVendorName(extractData.vendorName);
            if (
              typeof extractData.amountPaise === "number" &&
              extractData.amountPaise > 0
            ) {
              setAmountInput((extractData.amountPaise / 100).toFixed(2));
            }
          }
          if (
            Array.isArray(extractData.suggestedCategories) &&
            extractData.suggestedCategories.length > 0 &&
            !category.trim()
          ) {
            setCategory(extractData.suggestedCategories[0]);
          }
        }
      } catch {
        setAiMeta({
          aiStatus: "FAILED",
          aiBillDate: null,
          aiVendorName: null,
          aiAmountPaise: null,
          aiSuggestedCategories: [],
          aiError: "Extraction request failed",
        });
        if (role === "DIRECTOR") {
          setExtractionFallback(true);
        }
      } finally {
        setExtracting(false);
      }
    } catch {
      setUploadError("Network error while uploading. Please try again.");
      setUploading(false);
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!category.trim()) {
      setFormError("Please select or enter a category.");
      return;
    }

    let amountPaise: number | null = null;
    if (!isDirectorWithBill) {
      try {
        amountPaise = toPaise(amountInput, { requirePositive: true });
      } catch (err) {
        setFormError(
          err instanceof Error ? err.message : "Enter a valid INR amount."
        );
        return;
      }
    }

    if (isStaff) {
      if (!billDate.trim()) {
        setFormError("Please choose a valid bill date.");
        return;
      }
      if (!hasBill && !newFile && !noBillReason.trim()) {
        setFormError("Please explain why there is no bill.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/expenses/${expenseId}/resubmit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: category.trim(),
          notes: notes.trim(),
          billDate: isStaff ? billDate.trim() : null,
          vendorName: isStaff ? vendorName.trim() || null : null,
          amountPaise: !isDirectorWithBill ? amountPaise : null,
          noBillReason: isStaff && !hasBill ? noBillReason.trim() : null,
          file: newFile,
          ai: aiMeta,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error ?? "Could not resubmit this bill.");
        setSubmitting(false);
        return;
      }
      router.refresh();
    } catch {
      setFormError("Network error. Please try again.");
      setSubmitting(false);
    }
  }

  const allCategories = React.useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const item of [
      ...(aiMeta?.aiSuggestedCategories ?? []),
      ...categories,
    ]) {
      const key = item.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push(item.trim());
    }
    return list;
  }, [aiMeta, categories]);

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      {decisionReason ? (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-warning)]/35 bg-[var(--color-warning-bg)] px-4 py-3 text-sm text-[var(--color-warning)]"
        >
          <ArrowCounterClockwise
            size={18}
            weight="bold"
            className="shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold">Sent back for changes</p>
            <p>{decisionReason}</p>
          </div>
        </div>
      ) : null}

      {formError ? (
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
          <span>{formError}</span>
        </div>
      ) : null}

      {/* File replacement upload */}
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium text-[var(--color-text)]">
          Bill photo or PDF
        </span>
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf"
            onChange={handleFileSelected}
            className="sr-only"
            id="resubmit-file-input"
          />
          <Button
            variant="secondary"
            size="lg"
            disabled={uploading || extracting || submitting}
            onClick={() => fileInputRef.current?.click()}
          >
            <Camera size={20} weight="regular" aria-hidden="true" />
            {uploading
              ? "Uploading..."
              : extracting
                ? "Reading bill..."
                : newFile || initialFileName
                  ? "Replace bill file"
                  : "Upload bill file"}
          </Button>
          <span className="text-sm text-[var(--color-text-muted)] truncate">
            {newFile
              ? `New file ready: ${newFile.fileName}`
              : initialFileName
                ? `Current: ${initialFileName}`
                : "No file attached"}
          </span>
        </div>

        {extracting ? (
          <p className="inline-flex items-center gap-1.5 text-sm text-[var(--color-text-muted)]">
            <Sparkle size={16} aria-hidden="true" />
            Reading bill details automatically...
          </p>
        ) : null}

        {extractionFallback ? (
          <p className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] px-3.5 py-2.5 text-sm text-[var(--color-text-muted)]">
            Couldn&apos;t read this bill automatically. Our team will fill in the details.
          </p>
        ) : null}

        {uploadError ? (
          <p role="alert" className="text-sm font-medium text-[var(--color-danger)]">
            {uploadError}
          </p>
        ) : null}
      </div>

      {/* Staff fields (never shown to Director on a bill submission) */}
      {isStaff ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Bill date"
              type="date"
              required
              value={billDate}
              onChange={(e) => setBillDate(e.target.value)}
            />
            <Input
              label="Amount (INR)"
              type="text"
              inputMode="decimal"
              required
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
            />
          </div>
          <Input
            label="Vendor name"
            type="text"
            placeholder="Optional for cash or no-bill fares"
            value={vendorName}
            onChange={(e) => setVendorName(e.target.value)}
          />
          {!hasBill && !newFile ? (
            <Input
              label="Reason for no bill"
              type="text"
              required
              value={noBillReason}
              onChange={(e) => setNoBillReason(e.target.value)}
            />
          ) : null}
        </>
      ) : !hasBill ? (
        <Input
          label="Amount (INR)"
          type="text"
          inputMode="decimal"
          required
          value={amountInput}
          onChange={(e) => setAmountInput(e.target.value)}
        />
      ) : null}

      {/* Category chips + input */}
      <div className="flex flex-col gap-2">
        <Input
          label="Category"
          type="text"
          required
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        />
        {allCategories.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {allCategories.map((cat) => {
              const selected =
                category.trim().toLowerCase() === cat.toLowerCase();
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={[
                    "min-h-[44px] rounded-[var(--radius-full)] border px-3 py-1 text-sm font-medium transition-colors cursor-pointer",
                    selected
                      ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-on-primary)]"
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

      {/* Notes */}
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="resubmit-notes"
          className="text-sm font-medium text-[var(--color-text)]"
        >
          Notes
        </label>
        <textarea
          id="resubmit-notes"
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Add any helpful details for the reviewer"
          className="w-full rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3.5 py-2.5 text-base text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] hover:border-[var(--color-primary)]"
        />
      </div>

      <Button
        type="submit"
        size="lg"
        disabled={uploading || extracting || submitting}
        className="w-full sm:w-auto self-start"
      >
        <CheckCircle size={20} weight="bold" aria-hidden="true" />
        {submitting ? "Resubmitting..." : "Resubmit for review"}
      </Button>
    </form>
  );
}
