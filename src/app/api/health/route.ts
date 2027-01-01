import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
} from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

function hasValidHealthToken(request: NextRequest): boolean {
  const configured = process.env.HEALTHCHECK_TOKEN?.trim();
  if (!configured) {
    return false;
  }
  const provided = request.headers.get("x-healthcheck-token")?.trim() ?? "";
  const a = Buffer.from(configured, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function GET(request: NextRequest) {
  const checkDb = request.nextUrl.searchParams.get("db") === "1";
  const timestamp = new Date().toISOString();

  if (checkDb) {
    try {
      const ip = getClientIp(request);
      const limit = await checkRateLimit(`health:db:ip:${ip}`, 30, 60);
      if (!limit.allowed) {
        return rateLimitResponse(limit.retryAfterSeconds);
      }

      await db.execute(sql`SELECT 1`);
      if (hasValidHealthToken(request)) {
        return NextResponse.json({ status: "ok", db: "ok", timestamp });
      }
      return NextResponse.json({ status: "ok", timestamp });
    } catch (err) {
      console.error("Health check DB ping failed:", err);
      return NextResponse.json(
        { status: "error", timestamp },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  return NextResponse.json({ status: "ok", timestamp });
}
