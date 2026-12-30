import { GoogleGenAI, Type } from "@google/genai";
import { isValidCalendarDate } from "@/lib/expense-schemas";
import { toPaise } from "@/lib/money";

export type BillExtractionResult =
  | {
      aiStatus: "SUCCESS";
      billDate: string | null;
      vendorName: string | null;
      amountPaise: number | null;
      suggestedCategories: string[];
    }
  | {
      aiStatus: "FAILED";
      error: string;
    };

export interface BillExtractionInput {
  buffer: Buffer;
  mimeType: string;
  categories: string[];
}

export interface GeminiGenerateClient {
  models: {
    generateContent: (
      params: Record<string, unknown>
    ) => Promise<{ text?: string | null }>;
  };
}

export interface ExtractBillDeps {
  client?: GeminiGenerateClient;
  model?: string;
  timeoutMs?: number;
  apiKey?: string;
}

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_SUGGESTED_CATEGORIES = 5;
const MAX_VENDOR_LENGTH = 160;
const MAX_CATEGORY_LENGTH = 80;

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    billDate: {
      type: Type.STRING,
      nullable: true,
      description: "Invoice/bill date in YYYY-MM-DD format, or null if unclear.",
    },
    vendorName: {
      type: Type.STRING,
      nullable: true,
      description: "Merchant or vendor name as printed on the bill, or null.",
    },
    totalAmountInr: {
      type: Type.NUMBER,
      nullable: true,
      description:
        "Final payable total amount in Indian Rupees (INR), e.g. 450.50, or null if unclear.",
    },
    suggestedCategories: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        "Up to 5 matching category names ordered by relevance. Prefer existing categories when they fit.",
    },
    confidenceNote: {
      type: Type.STRING,
      nullable: true,
      description: "Optional brief note if image is blurry or partial.",
    },
  },
  required: ["billDate", "vendorName", "totalAmountInr", "suggestedCategories"],
};

export function buildBillExtractionPrompt(categories: string[]): string {
  const cleaned = categories.map((c) => c.trim()).filter(Boolean);
  const categoryList =
    cleaned.length > 0 ? cleaned.join(", ") : "Food, Travel, Transport, Rent, Entertainment, Vehicle maintenance, EMI, Other";

  return [
    "You are extracting structured expense details from an Indian company bill/receipt (image or PDF) in INR.",
    "Extract:",
    "- billDate: YYYY-MM-DD format if clearly readable, otherwise null.",
    "- vendorName: merchant or business name, otherwise null.",
    "- totalAmountInr: final grand total payable in INR as a positive number (e.g., 450.50), otherwise null.",
    `- suggestedCategories: choose up to ${MAX_SUGGESTED_CATEGORIES} relevant categories, prioritizing matches from the company's existing active categories below.`,
    `Existing active categories: ${categoryList}`,
    "If a field is unreadable or missing, return null instead of guessing.",
    "Return JSON matching the provided schema.",
  ].join("\n");
}

function sanitizeSuggestedCategories(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim().slice(0, MAX_CATEGORY_LENGTH);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
    if (result.length >= MAX_SUGGESTED_CATEGORIES) break;
  }

  return result;
}

function parseBillDate(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return isValidCalendarDate(trimmed) ? trimmed : null;
}

function parseVendorName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().slice(0, MAX_VENDOR_LENGTH);
  return trimmed.length > 0 ? trimmed : null;
}

function parseAmountPaise(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "number" && typeof raw !== "string") return null;
  try {
    return toPaise(raw, { requirePositive: true });
  } catch {
    return null;
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Gemini extraction timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function extractBillDetails(
  input: BillExtractionInput,
  deps: ExtractBillDeps = {}
): Promise<BillExtractionResult> {
  try {
    const model = deps.model || process.env.GEMINI_MODEL || DEFAULT_MODEL;
    const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    let client = deps.client;
    if (!client) {
      const apiKey =
        deps.apiKey !== undefined ? deps.apiKey : process.env.GEMINI_API_KEY;
      if (!apiKey || !apiKey.trim()) {
        return {
          aiStatus: "FAILED",
          error: "GEMINI_API_KEY is not configured",
        };
      }
      client = new GoogleGenAI({ apiKey }) as unknown as GeminiGenerateClient;
    }

    const prompt = buildBillExtractionPrompt(input.categories);
    const response = await withTimeout(
      client.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: input.mimeType,
                  data: input.buffer.toString("base64"),
                },
              },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA,
          thinkingConfig: { thinkingBudget: 0 },
        },
      }),
      timeoutMs
    );

    const text = response.text?.trim();
    if (!text) {
      return {
        aiStatus: "FAILED",
        error: "Gemini returned an empty response",
      };
    }

    let parsed: Record<string, unknown>;
    try {
      const json: unknown = JSON.parse(text);
      if (!json || typeof json !== "object" || Array.isArray(json)) {
        return {
          aiStatus: "FAILED",
          error: "Gemini returned non-object JSON",
        };
      }
      parsed = json as Record<string, unknown>;
    } catch {
      return {
        aiStatus: "FAILED",
        error: "Gemini returned malformed JSON",
      };
    }

    return {
      aiStatus: "SUCCESS",
      billDate: parseBillDate(parsed.billDate),
      vendorName: parseVendorName(parsed.vendorName),
      amountPaise: parseAmountPaise(parsed.totalAmountInr),
      suggestedCategories: sanitizeSuggestedCategories(
        parsed.suggestedCategories
      ),
    };
  } catch (err) {
    return {
      aiStatus: "FAILED",
      error:
        err instanceof Error && err.message
          ? err.message
          : "Bill extraction failed",
    };
  }
}
