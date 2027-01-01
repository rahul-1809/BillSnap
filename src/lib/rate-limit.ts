import { NextResponse } from "next/server";
import { lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { rateLimits } from "@/db/schema";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Extracts client IP safely behind a reverse proxy.
 * Uses the rightmost X-Forwarded-For entry (appended by the proxy, not client-prepended),
 * falling back to x-real-ip / cf-connecting-ip when X-Forwarded-For is absent.
 */
export function getClientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1].slice(0, 64);
    }
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);

  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp.slice(0, 64);

  return "unknown";
}

/**
 * Postgres-backed fixed-window rate limiter.
 * Persists across deploys/restarts and works across multiple app replicas with no extra Redis cost.
 */
export async function checkRateLimit(
  key: string,
  maxRequests: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const safeKey = key.slice(0, 200);
  const now = new Date();
  const nextReset = new Date(now.getTime() + windowSeconds * 1000);
  // Serialize Dates to ISO strings before interpolating inside Drizzle raw sql`` templates
  // because postgres.js rejects raw Date objects in untyped sql parameters.
  const nowIso = now.toISOString();
  const nextResetIso = nextReset.toISOString();

  const [row] = await db
    .insert(rateLimits)
    .values({
      key: safeKey,
      count: 1,
      resetAt: nextReset,
    })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`CASE WHEN ${rateLimits.resetAt} <= ${nowIso}::timestamptz THEN 1 ELSE ${rateLimits.count} + 1 END`,
        resetAt: sql`CASE WHEN ${rateLimits.resetAt} <= ${nowIso}::timestamptz THEN ${nextResetIso}::timestamptz ELSE ${rateLimits.resetAt} END`,
      },
    })
    .returning({
      count: rateLimits.count,
      resetAt: rateLimits.resetAt,
    });

  // Occasional opportunistic cleanup of expired buckets (~2% of calls)
  if (Math.random() < 0.02) {
    void db.delete(rateLimits).where(lt(rateLimits.resetAt, now)).catch(() => {
      // Non-fatal background cleanup
    });
  }

  const currentCount = Number(row?.count ?? 1);
  const resetAtMs = row?.resetAt
    ? new Date(row.resetAt).getTime()
    : nextReset.getTime();
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((resetAtMs - now.getTime()) / 1000)
  );

  return {
    allowed: currentCount <= maxRequests,
    remaining: Math.max(0, maxRequests - currentCount),
    retryAfterSeconds,
  };
}

export function rateLimitResponse(
  retryAfterSeconds: number,
  message = "Too many requests. Please wait a moment and try again."
): NextResponse {
  return NextResponse.json(
    { error: message },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSeconds),
        "Cache-Control": "no-store",
      },
    }
  );
}
