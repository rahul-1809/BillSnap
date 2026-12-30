const INR_FORMATTER = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export interface ToPaiseOptions {
  requirePositive?: boolean;
}

/**
 * Parses an INR amount string or number into integer paise.
 * Throws an Error on invalid format, negative numbers, >2 decimals,
 * or zero when requirePositive is true (default).
 */
export function toPaise(
  input: string | number,
  options: ToPaiseOptions = {}
): number {
  const { requirePositive = true } = options;

  let normalized: string;
  if (typeof input === "number") {
    if (!Number.isFinite(input)) {
      throw new Error("Invalid INR amount");
    }
    normalized = String(input);
  } else if (typeof input === "string") {
    normalized = input.replace(/[₹,\s]/g, "");
  } else {
    throw new Error("Invalid INR amount");
  }

  if (!normalized || !/^-?\d+(\.\d+)?$/.test(normalized)) {
    throw new Error("Please enter a valid INR amount");
  }

  if (normalized.startsWith("-")) {
    throw new Error("Amount cannot be negative");
  }

  const [wholePart, fractionPart = ""] = normalized.split(".");
  if (fractionPart.length > 2) {
    throw new Error("Amount can have at most 2 decimal places");
  }

  const whole = Number.parseInt(wholePart, 10);
  const paiseFraction = Number.parseInt(fractionPart.padEnd(2, "0"), 10);
  const paise = whole * 100 + paiseFraction;

  if (!Number.isSafeInteger(paise)) {
    throw new Error("Amount is too large");
  }

  if (requirePositive && paise <= 0) {
    throw new Error("Amount must be greater than ₹0.00");
  }

  return paise;
}

/**
 * Formats integer paise using Indian numbering system (en-IN).
 * Example: formatInr(12450050) === "₹1,24,500.50"
 */
export function formatInr(amountPaise: number): string {
  return INR_FORMATTER.format(amountPaise / 100);
}
