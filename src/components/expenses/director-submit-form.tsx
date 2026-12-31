"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  UploadSimple,
  Check,
  FilePdf,
  Image as ImageIcon,
  Receipt,
  WarningCircle,
  SpinnerGap,
  Trash,
  Sparkle,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toPaise } from "@/lib/money";
import { ALLOWED_MIME_TYPES, validateBillFile } from "@/lib/upload-validation";
import { compressBillImage } from "@/lib/compress-image";

export interface UploadedBillMeta {
  fileKey: string;
  fileName: string;
  fileMimeType: string;
  fileSizeBytes: number;
}

export interface HiddenAiData {
  aiStatus?: "SUCCESS" | "FAILED" | "SKIPPED";
  aiBillDate?: string | null;
  aiVendorName?: string | null;
  aiAmountPaise?: number | null;
  aiSuggestedCategories?: string[];
  aiError?: string | null;
}

export interface DirectorSubmitFormProps {
  categories: string[];
  onFileUploaded?: (file: File, uploaded: UploadedBillMeta) => Promise<HiddenAiData | null>;
}

const ACCEPT_ATTR = [
  ...ALLOWED_MIME_TYPES,
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".heic",
  ".heif",
  ".pdf",
].join(",");

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DirectorSubmitForm({
  categories,
  onFileUploaded,
}: DirectorSubmitFormProps) {
  const router = useRouter();
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const cameraInputRef = React.useRef<HTMLInputElement>(null);
  const errorSummaryRef = React.useRef<HTMLDivElement>(null);

  const [hasBill, setHasBill] = React.useState(true);
  const [uploadedFile, setUploadedFile] = React.useState<UploadedBillMeta | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [dragActive, setDragActive] = React.useState(false);

  // Clean hook state for Phase 3 Gemini extraction (never rendered to Director)
  const [aiData, setAiData] = React.useState<HiddenAiData>({});
  const [extracting, setExtracting] = React.useState(false);
  const [extractionNotice, setExtractionNotice] = React.useState<string | null>(null);

  // Visible fields strictly limited per submit.md
  const [selectedCategory, setSelectedCategory] = React.useState("");
  const [customCategory, setCustomCategory] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [amountInput, setAmountInput] = React.useState("");

  const [submitting, setSubmitting] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);

  const aiSuggestedSet = React.useMemo(
    () =>
      new Set(
        (aiData.aiSuggestedCategories ?? [])
          .map((item) => item.trim().toLowerCase())
          .filter(Boolean)
      ),
    [aiData.aiSuggestedCategories]
  );

  const suggestedChips = React.useMemo(() => {
    const aiSuggested = aiData.aiSuggestedCategories ?? [];
    const seen = new Set<string>();
    const merged: string[] = [];
    for (const item of [...aiSuggested, ...categories]) {
      const clean = item.trim();
      const key = clean.toLowerCase();
      if (clean && !seen.has(key)) {
        seen.add(key);
        merged.push(clean);
      }
    }
    return merged;
  }, [aiData.aiSuggestedCategories, categories]);

  const effectiveCategory = (customCategory.trim() || selectedCategory).trim();

  async function handleFileSelected(file: File | undefined) {
    if (!file) return;
    setUploadError(null);
    setExtractionNotice(null);
    setFieldErrors((prev) => ({ ...prev, file: "" }));

    const validation = validateBillFile({
      name: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
    });
    if (!validation.ok) {
      setUploadError(validation.error);
      return;
    }

    setUploading(true);
    try {
      const prepared = await compressBillImage(file);
      const fd = new FormData();
      fd.append("file", prepared);
      const res = await fetch("/api/expenses/upload", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setUploadError(data.error ?? "Could not upload bill. Please try again.");
        return;
      }

      const meta: UploadedBillMeta = {
        fileKey: data.fileKey,
        fileName: data.fileName,
        fileMimeType: data.fileMimeType,
        fileSizeBytes: data.fileSizeBytes,
      };
      setUploadedFile(meta);
      setAiData({ aiStatus: "SKIPPED" });

      if (onFileUploaded) {
        setExtracting(true);
        try {
          const extracted = await onFileUploaded(file, meta);
          if (extracted) {
            setAiData(extracted);
            if (extracted.aiStatus === "FAILED") {
              setExtractionNotice(
                "Couldn't read this bill automatically. Our team will fill in the details."
              );
            } else if (
              extracted.aiSuggestedCategories &&
              extracted.aiSuggestedCategories.length > 0 &&
              !selectedCategory &&
              !customCategory
            ) {
              setSelectedCategory(extracted.aiSuggestedCategories[0]);
            }
          }
        } catch {
          setAiData({ aiStatus: "FAILED" });
          setExtractionNotice(
            "Couldn't read this bill automatically. Our team will fill in the details."
          );
        } finally {
          setExtracting(false);
        }
      }
    } catch {
      setUploadError("Network error while uploading bill. Please try again.");
    } finally {
      setUploading(false);
    }
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0];
    void handleFileSelected(dropped);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const nextErrors: Record<string, string> = {};

    if (hasBill && !uploadedFile) {
      nextErrors.file = "Please upload or snap a photo of the bill.";
    }

    let amountPaise: number | undefined;
    if (!hasBill) {
      try {
        amountPaise = toPaise(amountInput, { requirePositive: true });
      } catch (err) {
        nextErrors.amount =
          err instanceof Error ? err.message : "Enter a valid INR amount.";
      }
      if (!notes.trim()) {
        nextErrors.notes = "Please explain why there is no bill in the notes.";
      }
    }

    if (!effectiveCategory) {
      nextErrors.category = "Please select a category or type a new one.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormError("Please fix the highlighted fields before submitting.");
      requestAnimationFrame(() => errorSummaryRef.current?.focus());
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const payload = hasBill
        ? {
            hasBill: true,
            category: effectiveCategory,
            notes: notes.trim(),
            ...uploadedFile,
            ...aiData,
          }
        : {
            hasBill: false,
            amountPaise,
            category: effectiveCategory,
            notes: notes.trim(),
          };

      const res = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok) {
        setFormError(data.error ?? "Could not submit your bill.");
        requestAnimationFrame(() => errorSummaryRef.current?.focus());
        return;
      }

      router.push("/bills?submitted=1");
      router.refresh();
    } catch {
      setFormError("Network error while submitting. Please try again.");
      requestAnimationFrame(() => errorSummaryRef.current?.focus());
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5 pb-28 md:pb-6">
      {/* Mode toggle */}
      <div
        role="group"
        aria-label="Bill attachment mode"
        className="grid grid-cols-2 gap-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-1.5"
      >
        <button
          type="button"
          onClick={() => {
            setHasBill(true);
            setFieldErrors({});
            setFormError(null);
          }}
          aria-pressed={hasBill}
          className={[
            "inline-flex items-center justify-center gap-2 min-h-[44px] rounded-[var(--radius-md)] px-3 text-sm font-medium transition-colors cursor-pointer",
            hasBill
              ? "bg-[var(--color-primary)] text-[var(--color-on-primary)]"
              : "text-[var(--color-text-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-text)]",
          ].join(" ")}
        >
          <Camera size={18} weight={hasBill ? "fill" : "regular"} aria-hidden="true" />
          Upload Bill
        </button>
        <button
          type="button"
          onClick={() => {
            setHasBill(false);
            setFieldErrors({});
            setFormError(null);
          }}
          aria-pressed={!hasBill}
          className={[
            "inline-flex items-center justify-center gap-2 min-h-[44px] rounded-[var(--radius-md)] px-3 text-sm font-medium transition-colors cursor-pointer",
            !hasBill
              ? "bg-[var(--color-primary)] text-[var(--color-on-primary)]"
              : "text-[var(--color-text-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-text)]",
          ].join(" ")}
        >
          <Receipt size={18} weight={!hasBill ? "fill" : "regular"} aria-hidden="true" />
          No Bill
        </button>
      </div>

      {/* Focusable error summary */}
      {formError ? (
        <div
          ref={errorSummaryRef}
          tabIndex={-1}
          role="alert"
          className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-danger)]/30 bg-[var(--color-danger-bg)] p-3.5 text-sm text-[var(--color-danger)]"
        >
          <WarningCircle size={20} weight="fill" className="shrink-0 mt-0.5" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      ) : null}

      {hasBill ? (
        <Card className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium text-[var(--color-text)]">
              Bill photo or PDF
              <span className="ml-0.5 text-[var(--color-danger)]" aria-hidden="true">
                *
              </span>
            </span>
            <span className="text-sm text-[var(--color-text-muted)]">
              JPG, PNG, WebP, HEIC, or PDF up to 15 MB.
            </span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPT_ATTR}
            className="sr-only"
            aria-describedby={fieldErrors.file || uploadError ? "director-file-error" : undefined}
            onChange={(e) => {
              void handleFileSelected(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(e) => {
              void handleFileSelected(e.target.files?.[0]);
              e.target.value = "";
            }}
          />

          {uploadedFile ? (
            <div className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] p-3.5">
              <div className="flex items-center gap-3 min-w-0">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-surface)] border border-[var(--color-border)] text-[var(--color-teal)]">
                  {uploadedFile.fileMimeType === "application/pdf" ? (
                    <FilePdf size={22} weight="fill" aria-hidden="true" />
                  ) : (
                    <ImageIcon size={22} weight="fill" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[var(--color-text)]">
                    {uploadedFile.fileName}
                  </p>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    {formatFileSize(uploadedFile.fileSizeBytes)} · Uploaded
                  </p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="md"
                onClick={() => {
                  setUploadedFile(null);
                  setAiData({});
                  setExtractionNotice(null);
                }}
                aria-label="Remove uploaded bill"
                className="shrink-0 min-w-[44px] text-[var(--color-text-muted)] hover:text-[var(--color-danger)]"
              >
                <Trash size={18} aria-hidden="true" />
              </Button>
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={[
                "flex min-h-[140px] flex-col items-center justify-center gap-3 rounded-[var(--radius-lg)] border-2 border-dashed p-5 text-center transition-colors",
                dragActive
                  ? "border-[var(--color-teal)] bg-[var(--color-success-bg)]"
                  : fieldErrors.file || uploadError
                    ? "border-[var(--color-danger)] bg-[var(--color-danger-bg)]/40"
                    : "border-[var(--color-border-strong)] bg-[var(--color-surface-muted)]/50",
              ].join(" ")}
            >
              {uploading ? (
                <div className="flex flex-col items-center gap-2 text-sm text-[var(--color-text-muted)]">
                  <SpinnerGap size={28} className="animate-spin text-[var(--color-teal)]" aria-hidden="true" />
                  <span>Uploading bill securely…</span>
                </div>
              ) : (
                <>
                  <p className="text-sm font-medium text-[var(--color-text)]">
                    Snap a photo or choose a file
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <Button
                      variant="primary"
                      size="lg"
                      onClick={() => cameraInputRef.current?.click()}
                    >
                      <Camera size={20} weight="regular" aria-hidden="true" />
                      Take Photo
                    </Button>
                    <Button
                      variant="secondary"
                      size="lg"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <UploadSimple size={20} weight="regular" aria-hidden="true" />
                      Choose File
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}

          {extracting ? (
            <p className="flex items-center gap-2 text-sm text-[var(--color-text-muted)] animate-pulse">
              <SpinnerGap size={16} className="animate-spin" aria-hidden="true" />
              Reading bill details…
            </p>
          ) : null}

          {extractionNotice ? (
            <p className="rounded-[var(--radius-md)] border border-[var(--color-accent)]/30 bg-[var(--color-warning-bg)] px-3.5 py-2.5 text-sm text-[var(--color-warning)]">
              {extractionNotice}
            </p>
          ) : null}

          {uploadError || fieldErrors.file ? (
            <p
              id="director-file-error"
              role="alert"
              className="text-sm font-medium text-[var(--color-danger)]"
            >
              {uploadError || fieldErrors.file}
            </p>
          ) : null}
        </Card>
      ) : (
        <Card className="flex flex-col gap-4">
          <Input
            label="Amount (INR)"
            name="amount"
            inputMode="decimal"
            placeholder="e.g. 450.00"
            required
            value={amountInput}
            onChange={(e) => {
              setAmountInput(e.target.value);
              if (fieldErrors.amount) {
                setFieldErrors((prev) => ({ ...prev, amount: "" }));
              }
            }}
            error={fieldErrors.amount}
            hint="Our team will record the date and verify this no-bill expense."
          />
        </Card>
      )}

      {/* Category & Notes (Director sees ONLY these when uploading a bill) */}
      <Card className="flex flex-col gap-5">
        <fieldset className="flex flex-col gap-2.5">
          <legend className="text-sm font-medium text-[var(--color-text)]">
            Category
            <span className="ml-0.5 text-[var(--color-danger)]" aria-hidden="true">
              *
            </span>
          </legend>

          {aiSuggestedSet.size > 0 ? (
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-warning)]">
              <Sparkle size={14} weight="fill" aria-hidden="true" />
              Suggested from bill
            </p>
          ) : null}

          <div
            className="flex flex-wrap gap-2"
            aria-describedby={fieldErrors.category ? "director-category-error" : undefined}
          >
            {suggestedChips.map((cat) => {
              const isSelected =
                !customCategory.trim() &&
                selectedCategory.toLowerCase() === cat.toLowerCase();
              const isSuggested = aiSuggestedSet.has(cat.toLowerCase());
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setSelectedCategory(cat);
                    setCustomCategory("");
                    if (fieldErrors.category) {
                      setFieldErrors((prev) => ({ ...prev, category: "" }));
                    }
                  }}
                  className={[
                    "inline-flex items-center gap-1.5 min-h-[44px] rounded-[var(--radius-full)] border px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors cursor-pointer",
                    isSelected
                      ? "bg-[var(--color-primary)] text-[var(--color-on-primary)] border-[var(--color-primary)]"
                      : isSuggested
                        ? "border-[var(--color-accent)] bg-[var(--color-warning-bg)] text-[var(--color-text)] hover:bg-[var(--color-warning-bg)]/80"
                        : "bg-[var(--color-surface)] text-[var(--color-text)] border-[var(--color-border-strong)] hover:bg-[var(--color-surface-muted)]",
                  ].join(" ")}
                >
                  {isSelected ? (
                    <Check size={16} weight="bold" aria-hidden="true" />
                  ) : isSuggested ? (
                    <Sparkle
                      size={14}
                      weight="fill"
                      className="text-[var(--color-warning)]"
                      aria-hidden="true"
                    />
                  ) : null}
                  {cat}
                  {isSuggested && !isSelected ? (
                    <span className="sr-only"> (suggested)</span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <Input
            label="Or type a custom category"
            name="customCategory"
            placeholder="e.g. Guest gifts"
            value={customCategory}
            onChange={(e) => {
              setCustomCategory(e.target.value);
              if (e.target.value.trim()) {
                setSelectedCategory("");
              }
              if (fieldErrors.category) {
                setFieldErrors((prev) => ({ ...prev, category: "" }));
              }
            }}
          />
          {fieldErrors.category ? (
            <p
              id="director-category-error"
              role="alert"
              className="text-sm font-medium text-[var(--color-danger)]"
            >
              {fieldErrors.category}
            </p>
          ) : null}
        </fieldset>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="director-notes"
            className="text-sm font-medium text-[var(--color-text)]"
          >
            {hasBill ? "Notes (optional)" : "Notes (why is there no bill?)"}
            {!hasBill ? (
              <span className="ml-0.5 text-[var(--color-danger)]" aria-hidden="true">
                *
              </span>
            ) : null}
          </label>
          <textarea
            id="director-notes"
            name="notes"
            rows={3}
            required={!hasBill}
            aria-invalid={fieldErrors.notes ? "true" : undefined}
            aria-describedby={fieldErrors.notes ? "director-notes-error" : undefined}
            placeholder={
              hasBill
                ? "Add a short note if helpful (e.g. client meeting, site visit)"
                : "Explain briefly why there is no bill (e.g. cash auto fare from airport)"
            }
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              if (fieldErrors.notes) {
                setFieldErrors((prev) => ({ ...prev, notes: "" }));
              }
            }}
            className={[
              "w-full rounded-[var(--radius-md)] border bg-[var(--color-surface)] px-3.5 py-2.5 text-base text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] transition-colors",
              fieldErrors.notes
                ? "border-[var(--color-danger)]"
                : "border-[var(--color-border-strong)] hover:border-[var(--color-primary)]",
            ].join(" ")}
          />
          {fieldErrors.notes ? (
            <p
              id="director-notes-error"
              role="alert"
              className="text-sm font-medium text-[var(--color-danger)]"
            >
              {fieldErrors.notes}
            </p>
          ) : null}
        </div>
      </Card>

      {/* Sticky mobile bottom submit bar */}
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 border-t border-[var(--color-border)] bg-[var(--color-surface)]/95 backdrop-blur px-4 pt-3 pb-3 md:static md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
        <div className="mx-auto max-w-2xl md:max-w-none flex md:justify-end">
          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={uploading || submitting}
            className="md:w-auto md:min-w-[200px]"
          >
            {submitting ? (
              <>
                <SpinnerGap size={18} className="animate-spin" aria-hidden="true" />
                Submitting…
              </>
            ) : (
              "Submit Bill"
            )}
          </Button>
        </div>
      </div>
    </form>
  );
}
