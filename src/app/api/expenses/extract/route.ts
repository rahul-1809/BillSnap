import { NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { categories } from "@/db/schema";
import { requireRole } from "@/lib/auth-helpers";
import { handleApiError } from "@/lib/api-error";
import { BILL_FILE_KEY_REGEX } from "@/lib/expense-schemas";
import { extractBillDetails } from "@/lib/gemini";
import {
  getBillExtraction,
  saveBillExtraction,
} from "@/lib/extraction-cache";
import { getBillObjectBuffer } from "@/lib/r2";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { ALLOWED_MIME_TYPES, validateBillFile } from "@/lib/upload-validation";

export const dynamic = "force-dynamic";

const extractRequestSchema = z.object({
  fileKey: z
    .string()
    .trim()
    .regex(BILL_FILE_KEY_REGEX, "Invalid bill file reference."),
  fileMimeType: z.enum(ALLOWED_MIME_TYPES),
});

export async function POST(request: Request) {
  try {
    const user = await requireRole(["DIRECTOR", "MANAGER", "ASSISTANT"]);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const parsed = extractRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid extraction request.",
        },
        { status: 400 }
      );
    }

    const { fileKey, fileMimeType } = parsed.data;

    // Enforce ownership: users may only extract files they uploaded under their own prefix
    if (!fileKey.startsWith(`bills/${user.id}/`)) {
      return NextResponse.json(
        { error: "You do not have permission to access this file." },
        { status: 403 }
      );
    }

    // Ensure fileKey extension matches declared fileMimeType
    const typeMatch = validateBillFile({
      name: fileKey,
      mimeType: fileMimeType,
      sizeBytes: 1,
    });
    if (!typeMatch.ok) {
      return NextResponse.json({ error: typeMatch.error }, { status: 400 });
    }

    // Reuse existing extraction for the same fileKey to prevent duplicate Gemini billing
    const existing = await getBillExtraction(fileKey, user.id);
    if (existing) {
      if (existing.aiStatus === "FAILED") {
        return NextResponse.json(
          {
            aiStatus: "FAILED",
            suggestedCategories: [],
            error: existing.aiError ?? "Bill extraction failed",
          },
          { status: 200, headers: { "Cache-Control": "no-store" } }
        );
      }

      if (user.role === "DIRECTOR") {
        return NextResponse.json(
          {
            aiStatus: "SUCCESS",
            suggestedCategories: existing.suggestedCategories,
          },
          { status: 200, headers: { "Cache-Control": "no-store" } }
        );
      }

      return NextResponse.json(
        {
          aiStatus: "SUCCESS",
          billDate: existing.billDate,
          vendorName: existing.vendorName,
          amountPaise: existing.amountPaise,
          suggestedCategories: existing.suggestedCategories,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    // Rate-limit fresh paid Gemini calls per user
    const limit = await checkRateLimit(`extract:user:${user.id}`, 15, 60 * 60);
    if (!limit.allowed) {
      return rateLimitResponse(
        limit.retryAfterSeconds,
        "Bill reading limit reached. Please wait before trying again."
      );
    }

    let buffer: Buffer;
    try {
      buffer = await getBillObjectBuffer(fileKey);
    } catch (err) {
      console.error("Failed to fetch bill from R2 for extraction:", err);
      return NextResponse.json(
        {
          aiStatus: "FAILED",
          error: "Could not read uploaded bill file.",
          suggestedCategories: [],
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    let categoryNames: string[] = [];
    try {
      const categoryRows = await db
        .select({ name: categories.name })
        .from(categories)
        .orderBy(asc(categories.name));
      categoryNames = categoryRows.map((c) => c.name);
    } catch (err) {
      console.error("Failed to load categories for extraction prompt:", err);
    }

    const result = await extractBillDetails({
      buffer,
      mimeType: fileMimeType,
      categories: categoryNames,
    });

    if (result.aiStatus === "FAILED") {
      console.error("Gemini bill extraction failed:", result.error);
      const sanitizedError = result.error.toLowerCase().includes("timed out")
        ? "Bill extraction timed out"
        : "Bill extraction failed";
      await saveBillExtraction(fileKey, user.id, {
        aiStatus: "FAILED",
        billDate: null,
        vendorName: null,
        amountPaise: null,
        suggestedCategories: [],
        aiError: sanitizedError,
      });
      return NextResponse.json(
        {
          aiStatus: "FAILED",
          suggestedCategories: [],
          error: sanitizedError,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    // Persist server-side so Director never receives financial fields and no client can spoof them
    await saveBillExtraction(fileKey, user.id, {
      aiStatus: "SUCCESS",
      billDate: result.billDate ?? null,
      vendorName: result.vendorName ?? null,
      amountPaise: result.amountPaise ?? null,
      suggestedCategories: result.suggestedCategories ?? [],
      aiError: null,
    });

    if (user.role === "DIRECTOR") {
      return NextResponse.json(
        {
          aiStatus: "SUCCESS",
          suggestedCategories: result.suggestedCategories,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      {
        aiStatus: "SUCCESS",
        billDate: result.billDate,
        vendorName: result.vendorName,
        amountPaise: result.amountPaise,
        suggestedCategories: result.suggestedCategories,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(
      err,
      "expenses/extract POST",
      "Could not extract bill details. Please try again."
    );
  }
}
