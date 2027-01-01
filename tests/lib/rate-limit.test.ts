import { describe, expect, it, vi } from "vitest";
import { getClientIp } from "@/lib/rate-limit";

describe("rate-limit helpers", () => {
  it("prefers rightmost X-Forwarded-For entry to resist client-spoofed headers", () => {
    const req = new Request("http://localhost/test", {
      headers: {
        "x-real-ip": "1.2.3.4",
        "x-forwarded-for": "spoofed.ip, 198.51.100.25",
      },
    });
    expect(getClientIp(req)).toBe("198.51.100.25");
  });

  it("falls back to x-real-ip, cf-connecting-ip, then unknown", () => {
    expect(
      getClientIp(
        new Request("http://localhost/test", {
          headers: { "x-real-ip": "203.0.113.10" },
        })
      )
    ).toBe("203.0.113.10");
    expect(
      getClientIp(
        new Request("http://localhost/test", {
          headers: { "cf-connecting-ip": "203.0.113.11" },
        })
      )
    ).toBe("203.0.113.11");
    expect(getClientIp(new Request("http://localhost/test"))).toBe("unknown");
  });

  it("does not pass raw Date instances into Drizzle sql template in checkRateLimit", async () => {
    const returning = vi.fn().mockResolvedValue([
      { count: 1, resetAt: new Date(Date.now() + 60_000) },
    ]);
    const onConflictDoUpdate = vi.fn().mockReturnValue({ returning });
    const values = vi.fn().mockReturnValue({ onConflictDoUpdate });
    const insert = vi.fn().mockReturnValue({ values });

    vi.resetModules();
    vi.doMock("@/db", () => ({
      db: {
        insert,
        delete: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) }),
      },
    }));

    const { checkRateLimit } = await import("@/lib/rate-limit");
    const res = await checkRateLimit("test:key", 5, 60);
    expect(res.allowed).toBe(true);
    expect(res.remaining).toBe(4);

    const setArg = onConflictDoUpdate.mock.calls[0]?.[0]?.set;
    const countChunks = setArg.count.queryChunks as unknown[];
    const resetChunks = setArg.resetAt.queryChunks as unknown[];
    expect(countChunks.some((c) => c instanceof Date)).toBe(false);
    expect(resetChunks.some((c) => c instanceof Date)).toBe(false);
    const sqlText = [...countChunks, ...resetChunks]
      .filter((c): c is { value: string[] } => Boolean(c && typeof c === "object" && "value" in c))
      .flatMap((c) => c.value)
      .join(" ");
    expect(sqlText).toContain("::timestamptz");

    vi.doUnmock("@/db");
  });
});
