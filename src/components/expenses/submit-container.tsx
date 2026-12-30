"use client";

import * as React from "react";
import type { UserRole } from "@/db/schema";
import {
  DirectorSubmitForm,
  type HiddenAiData,
  type UploadedBillMeta,
} from "@/components/expenses/director-submit-form";
import { StaffSubmitForm } from "@/components/expenses/staff-submit-form";

export interface SubmitContainerProps {
  role: UserRole;
  categories: string[];
}

export function SubmitContainer({ role, categories }: SubmitContainerProps) {
  const handleExtract = React.useCallback(
    async (
      _file: File,
      uploaded: UploadedBillMeta
    ): Promise<HiddenAiData | null> => {
      const res = await fetch("/api/expenses/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileKey: uploaded.fileKey,
          fileMimeType: uploaded.fileMimeType,
        }),
      });

      if (!res.ok) {
        return { aiStatus: "FAILED", aiSuggestedCategories: [] };
      }

      const data = await res.json();
      if (data.aiStatus !== "SUCCESS") {
        return {
          aiStatus: "FAILED",
          aiSuggestedCategories: [],
          aiError: typeof data.error === "string" ? data.error.slice(0, 500) : null,
        };
      }

      return {
        aiStatus: "SUCCESS",
        aiBillDate: typeof data.billDate === "string" ? data.billDate : null,
        aiVendorName:
          typeof data.vendorName === "string" ? data.vendorName : null,
        aiAmountPaise:
          typeof data.amountPaise === "number" ? data.amountPaise : null,
        aiSuggestedCategories: Array.isArray(data.suggestedCategories)
          ? data.suggestedCategories
          : [],
      };
    },
    []
  );

  if (role === "DIRECTOR") {
    return (
      <DirectorSubmitForm
        categories={categories}
        onFileUploaded={handleExtract}
      />
    );
  }

  return (
    <StaffSubmitForm
      role={role}
      categories={categories}
      onFileUploaded={handleExtract}
    />
  );
}
