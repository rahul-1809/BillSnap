/**
 * Date helpers pinned to India Standard Time (IST / Asia/Kolkata, UTC+05:30).
 * Ensures default bill dates and "this month" dashboard windows match company
 * operations between 00:00 IST and 05:30 IST (previous UTC calendar day).
 */
const IST_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function getTodayIstIsoDate(now: Date = new Date()): string {
  const parts = IST_DATE_FORMATTER.formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value ?? "";
  const month = parts.find((part) => part.type === "month")?.value ?? "";
  const day = parts.find((part) => part.type === "day")?.value ?? "";
  return `${year}-${month}-${day}`;
}

export function getCurrentIstMonthBounds(now: Date = new Date()): {
  from: string;
  to: string;
} {
  const today = getTodayIstIsoDate(now);
  const [yearStr, monthStr] = today.split("-");
  const year = Number.parseInt(yearStr, 10);
  const month = Number.parseInt(monthStr, 10); // 1-12
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    from: `${yearStr}-${monthStr}-01`,
    to: `${yearStr}-${monthStr}-${String(lastDay).padStart(2, "0")}`,
  };
}
