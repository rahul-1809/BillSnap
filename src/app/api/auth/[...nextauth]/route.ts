import { NextRequest, NextResponse } from "next/server";
import { handlers } from "@/lib/auth";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
} from "@/lib/rate-limit";

export const { GET } = handlers;

export async function POST(request: NextRequest) {
  const normalizedPath = new URL(request.url).pathname.replace(/\/+$/, "");
  if (
    normalizedPath.endsWith("/callback/credentials") ||
    normalizedPath.includes("/signin/")
  ) {
    try {
      const ip = getClientIp(request);
      const limit = await checkRateLimit(`auth:post:ip:${ip}`, 30, 15 * 60);
      if (!limit.allowed) {
        return rateLimitResponse(
          limit.retryAfterSeconds,
          "Too many sign-in attempts. Please wait and try again."
        );
      }
    } catch (err) {
      console.error("[auth] rate limit check failed:", err);
      return NextResponse.json(
        { error: "Sign-in service is temporarily unavailable." },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  return handlers.POST(request);
}
