import { describe, it, expect, vi } from "vitest";
import {
  extractBillDetails,
  type GeminiGenerateClient,
} from "@/lib/gemini";

function makeMockClient(
  impl: (params: Record<string, unknown>) => Promise<{ text?: string | null }>
): { client: GeminiGenerateClient; generateContent: ReturnType<typeof vi.fn> } {
  const generateContent = vi.fn(impl);
  return {
    client: { models: { generateContent } },
    generateContent,
  };
}

describe("extractBillDetails", () => {
  const baseInput = {
    buffer: Buffer.from("fake-image-bytes"),
    mimeType: "image/jpeg",
    categories: ["Food", "Travel", "Transport", "Rent"],
  };

  it("parses valid JSON response and converts INR amount to paise", async () => {
    const { client, generateContent } = makeMockClient(async () => ({
      text: JSON.stringify({
        billDate: "2026-12-15",
        vendorName: "Grand Cafe",
        totalAmountInr: 450.5,
        suggestedCategories: ["Food", "food", "  Entertainment  ", "Travel"],
        confidenceNote: "Clear receipt",
      }),
    }));

    const result = await extractBillDetails(baseInput, {
      client,
      model: "gemini-3.5-flash-lite",
    });

    expect(result).toEqual({
      aiStatus: "SUCCESS",
      billDate: "2026-12-15",
      vendorName: "Grand Cafe",
      amountPaise: 45050,
      suggestedCategories: ["Food", "Entertainment", "Travel"],
    });

    expect(generateContent).toHaveBeenCalledTimes(1);
    const callArgs = generateContent.mock.calls[0][0];
    expect(callArgs.model).toBe("gemini-3.5-flash-lite");
    const serialized = JSON.stringify(callArgs.contents);
    expect(serialized).toContain("Food");
    expect(serialized).toContain("Travel");
    expect(serialized).toContain("Transport");
    expect(serialized).toContain("Rent");
  });

  it("returns aiStatus FAILED on malformed JSON instead of throwing", async () => {
    const { client } = makeMockClient(async () => ({
      text: "{not valid json",
    }));

    const result = await extractBillDetails(baseInput, { client });

    expect(result.aiStatus).toBe("FAILED");
    if (result.aiStatus === "FAILED") {
      expect(result.error.length).toBeGreaterThan(0);
    }
  });

  it("returns aiStatus FAILED on empty response text", async () => {
    const { client } = makeMockClient(async () => ({
      text: "",
    }));

    const result = await extractBillDetails(baseInput, { client });

    expect(result.aiStatus).toBe("FAILED");
  });

  it("returns aiStatus FAILED on API error instead of throwing", async () => {
    const { client } = makeMockClient(async () => {
      throw new Error("Gemini quota exceeded");
    });

    const result = await extractBillDetails(baseInput, { client });

    expect(result).toEqual({
      aiStatus: "FAILED",
      error: "Gemini quota exceeded",
    });
  });

  it("returns aiStatus FAILED on timeout", async () => {
    const { client } = makeMockClient(
      () => new Promise(() => {
        // intentionally never resolves
      })
    );

    const result = await extractBillDetails(baseInput, {
      client,
      timeoutMs: 25,
    });

    expect(result.aiStatus).toBe("FAILED");
    if (result.aiStatus === "FAILED") {
      expect(result.error.toLowerCase()).toContain("timed out");
    }
  });

  it("nulls out invalid calendar dates instead of crashing", async () => {
    const { client } = makeMockClient(async () => ({
      text: JSON.stringify({
        billDate: "2026-02-30",
        vendorName: "Hotel Alpha",
        totalAmountInr: 1200,
        suggestedCategories: ["Travel"],
      }),
    }));

    const result = await extractBillDetails(baseInput, { client });

    expect(result).toEqual({
      aiStatus: "SUCCESS",
      billDate: null,
      vendorName: "Hotel Alpha",
      amountPaise: 120000,
      suggestedCategories: ["Travel"],
    });
  });

  it("nulls out negative and zero amounts instead of throwing", async () => {
    const { client: negClient } = makeMockClient(async () => ({
      text: JSON.stringify({
        billDate: "2026-12-01",
        vendorName: "Refund Shop",
        totalAmountInr: -50,
        suggestedCategories: ["Other"],
      }),
    }));

    const negResult = await extractBillDetails(baseInput, { client: negClient });
    expect(negResult).toEqual({
      aiStatus: "SUCCESS",
      billDate: "2026-12-01",
      vendorName: "Refund Shop",
      amountPaise: null,
      suggestedCategories: ["Other"],
    });

    const { client: zeroClient } = makeMockClient(async () => ({
      text: JSON.stringify({
        billDate: "2026-12-01",
        vendorName: "Zero Shop",
        totalAmountInr: 0,
        suggestedCategories: [],
      }),
    }));

    const zeroResult = await extractBillDetails(baseInput, {
      client: zeroClient,
    });
    expect(zeroResult).toEqual({
      aiStatus: "SUCCESS",
      billDate: "2026-12-01",
      vendorName: "Zero Shop",
      amountPaise: null,
      suggestedCategories: [],
    });
  });

  it("caps suggestedCategories at 5 unique trimmed strings", async () => {
    const { client } = makeMockClient(async () => ({
      text: JSON.stringify({
        billDate: null,
        vendorName: null,
        totalAmountInr: null,
        suggestedCategories: [
          " Food ",
          "food",
          "Travel",
          "Transport",
          "Rent",
          "EMI",
          "Other",
          "",
        ],
      }),
    }));

    const result = await extractBillDetails(baseInput, { client });

    expect(result).toEqual({
      aiStatus: "SUCCESS",
      billDate: null,
      vendorName: null,
      amountPaise: null,
      suggestedCategories: ["Food", "Travel", "Transport", "Rent", "EMI"],
    });
  });

  it("returns aiStatus FAILED when API key is missing and no client is injected", async () => {
    const result = await extractBillDetails(baseInput, { apiKey: "" });

    expect(result.aiStatus).toBe("FAILED");
    if (result.aiStatus === "FAILED") {
      expect(result.error).toContain("GEMINI_API_KEY");
    }
  });
});
