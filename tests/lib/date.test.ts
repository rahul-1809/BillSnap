import { describe, expect, it } from "vitest";
import { getCurrentIstMonthBounds, getTodayIstIsoDate } from "@/lib/date";

describe("IST date helpers", () => {
  it("converts UTC evening to the next calendar day in IST (Asia/Kolkata)", () => {
    // 2026-12-31 18:45 UTC == 2027-01-01 00:15 IST
    const instant = new Date("2026-12-31T18:45:00.000Z");
    expect(getTodayIstIsoDate(instant)).toBe("2027-01-01");
    expect(getCurrentIstMonthBounds(instant)).toEqual({
      from: "2027-01-01",
      to: "2027-01-31",
    });
  });

  it("keeps UTC afternoon on the same IST day", () => {
    // 2026-12-31 10:00 UTC == 2026-12-31 15:30 IST
    const instant = new Date("2026-12-31T10:00:00.000Z");
    expect(getTodayIstIsoDate(instant)).toBe("2026-12-31");
    expect(getCurrentIstMonthBounds(instant)).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
    });
  });

  it("handles leap year February bounds accurately", () => {
    const leap = new Date("2028-02-15T12:00:00.000Z");
    expect(getCurrentIstMonthBounds(leap)).toEqual({
      from: "2028-02-01",
      to: "2028-02-29",
    });
  });
});
