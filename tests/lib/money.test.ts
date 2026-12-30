import { describe, it, expect } from "vitest";
import { toPaise, formatInr } from "@/lib/money";

describe("toPaise", () => {
  it("converts decimal INR strings cleanly to integer paise", () => {
    expect(toPaise("123.45")).toBe(12345);
    expect(toPaise("123.4")).toBe(12340);
    expect(toPaise("100")).toBe(10000);
    expect(toPaise(450.5)).toBe(45050);
  });

  it("handles commas, currency symbol, and surrounding whitespace", () => {
    expect(toPaise("1,200")).toBe(120000);
    expect(toPaise("  ₹1,24,500.50  ")).toBe(12450050);
  });

  it("throws on zero when requirePositive is true (default)", () => {
    expect(() => toPaise("0")).toThrow();
    expect(() => toPaise("0.00")).toThrow();
    expect(() => toPaise(0)).toThrow();
  });

  it("allows zero when requirePositive is false", () => {
    expect(toPaise("0", { requirePositive: false })).toBe(0);
    expect(toPaise(0, { requirePositive: false })).toBe(0);
  });

  it("throws on negative values", () => {
    expect(() => toPaise("-50")).toThrow();
    expect(() => toPaise(-50, { requirePositive: false })).toThrow();
  });

  it("throws on invalid non-numeric input", () => {
    expect(() => toPaise("abc")).toThrow();
    expect(() => toPaise("")).toThrow();
    expect(() => toPaise("   ")).toThrow();
    expect(() => toPaise(Number.NaN)).toThrow();
    expect(() => toPaise(Number.POSITIVE_INFINITY)).toThrow();
  });

  it("throws on more than 2 decimal places", () => {
    expect(() => toPaise("10.123")).toThrow();
  });
});

describe("formatInr", () => {
  it("formats paise as Indian Rupee currency with en-IN grouping", () => {
    expect(formatInr(12450050)).toBe("₹1,24,500.50");
    expect(formatInr(0)).toBe("₹0.00");
    expect(formatInr(500)).toBe("₹5.00");
    expect(formatInr(12345)).toBe("₹123.45");
  });
});
