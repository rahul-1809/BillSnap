import { and, eq, gt, lt } from "drizzle-orm";
import { db } from "@/db";
import { billExtractions } from "@/db/schema";
import type { AiStatus } from "@/db/schema";

export interface StoredExtraction {
  aiStatus: AiStatus;
  billDate: string | null;
  vendorName: string | null;
  amountPaise: number | null;
  suggestedCategories: string[];
  aiError: string | null;
}

const TTL_MS = 60 * 60 * 1000; // 1 hour

/**
 * Persists a server-side Gemini extraction in PostgreSQL so:
 * 1. Clients can NEVER forge `ai*` fields on submit/resubmit.
 * 2. Results survive container restarts and multi-replica routing.
 * 3. Re-calling /api/expenses/extract for the same fileKey can reuse the cached result.
 */
export async function saveBillExtraction(
  fileKey: string,
  uploadedById: string,
  data: StoredExtraction
): Promise<void> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + TTL_MS);

  await db
    .insert(billExtractions)
    .values({
      fileKey,
      uploadedById,
      aiStatus: data.aiStatus,
      billDate: data.billDate,
      vendorName: data.vendorName,
      amountPaise: data.amountPaise,
      suggestedCategories: data.suggestedCategories,
      aiError: data.aiError,
      expiresAt,
      createdAt: now,
    })
    .onConflictDoUpdate({
      target: billExtractions.fileKey,
      set: {
        uploadedById,
        aiStatus: data.aiStatus,
        billDate: data.billDate,
        vendorName: data.vendorName,
        amountPaise: data.amountPaise,
        suggestedCategories: data.suggestedCategories,
        aiError: data.aiError,
        expiresAt,
      },
    });

  if (Math.random() < 0.05) {
    void db
      .delete(billExtractions)
      .where(lt(billExtractions.expiresAt, now))
      .catch(() => {
        // Non-fatal background cleanup
      });
  }
}

export async function getBillExtraction(
  fileKey: string,
  uploadedById: string
): Promise<StoredExtraction | null> {
  const now = new Date();
  const [row] = await db
    .select({
      aiStatus: billExtractions.aiStatus,
      billDate: billExtractions.billDate,
      vendorName: billExtractions.vendorName,
      amountPaise: billExtractions.amountPaise,
      suggestedCategories: billExtractions.suggestedCategories,
      aiError: billExtractions.aiError,
    })
    .from(billExtractions)
    .where(
      and(
        eq(billExtractions.fileKey, fileKey),
        eq(billExtractions.uploadedById, uploadedById),
        gt(billExtractions.expiresAt, now)
      )
    )
    .limit(1);

  if (!row) return null;
  return {
    aiStatus: row.aiStatus,
    billDate: row.billDate,
    vendorName: row.vendorName,
    amountPaise: row.amountPaise,
    suggestedCategories: Array.isArray(row.suggestedCategories)
      ? row.suggestedCategories
      : [],
    aiError: row.aiError,
  };
}

export async function consumeBillExtraction(
  fileKey: string,
  uploadedById: string
): Promise<StoredExtraction | null> {
  const now = new Date();
  const [row] = await db
    .delete(billExtractions)
    .where(
      and(
        eq(billExtractions.fileKey, fileKey),
        eq(billExtractions.uploadedById, uploadedById),
        gt(billExtractions.expiresAt, now)
      )
    )
    .returning({
      aiStatus: billExtractions.aiStatus,
      billDate: billExtractions.billDate,
      vendorName: billExtractions.vendorName,
      amountPaise: billExtractions.amountPaise,
      suggestedCategories: billExtractions.suggestedCategories,
      aiError: billExtractions.aiError,
    });

  if (!row) return null;
  return {
    aiStatus: row.aiStatus,
    billDate: row.billDate,
    vendorName: row.vendorName,
    amountPaise: row.amountPaise,
    suggestedCategories: Array.isArray(row.suggestedCategories)
      ? row.suggestedCategories
      : [],
    aiError: row.aiError,
  };
}
