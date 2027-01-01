import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { and, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { invalidateJwtUserCache } from "@/lib/auth";
import { BCRYPT_COST, hashSetupToken } from "@/lib/auth-helpers";
import { handleApiError } from "@/lib/api-error";
import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
} from "@/lib/rate-limit";

const setupSchema = z.object({
  token: z.string().trim().min(10, "Invalid setup link").max(256),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password is too long"),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const ipLimit = await checkRateLimit(`setup:ip:${ip}`, 10, 15 * 60);
    if (!ipLimit.allowed) {
      return rateLimitResponse(
        ipLimit.retryAfterSeconds,
        "Too many setup attempts. Please wait and try again."
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body" },
        { status: 400 }
      );
    }

    const parsed = setupSchema.safeParse(body);
    if (!parsed.success) {
      const message =
        parsed.error.issues[0]?.message ?? "Please check your inputs";
      return NextResponse.json({ error: message }, { status: 400 });
    }

    const { token, password } = parsed.data;
    const tokenHash = hashSetupToken(token);
    const now = new Date();

    const tokenLimit = await checkRateLimit(
      `setup:tok:${tokenHash.slice(0, 24)}`,
      10,
      15 * 60
    );
    if (!tokenLimit.allowed) {
      return rateLimitResponse(
        tokenLimit.retryAfterSeconds,
        "Too many setup attempts for this link. Please wait and try again."
      );
    }

    // Validate token cheaply BEFORE running expensive bcrypt hashing (prevents unauthenticated CPU DoS)
    const [candidate] = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.setupTokenHash, tokenHash),
          eq(users.isActive, true),
          gt(users.setupTokenExpiresAt, now)
        )
      )
      .limit(1);

    if (!candidate) {
      return NextResponse.json(
        {
          error:
            "This setup link is invalid or has expired. Ask your Financial Manager for a new link.",
        },
        { status: 400 }
      );
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

    // Atomic single-use redemption + revoke all existing JWT sessions via sessionVersion bump
    const updated = await db
      .update(users)
      .set({
        passwordHash,
        setupTokenHash: null,
        setupTokenExpiresAt: null,
        sessionVersion: sql`${users.sessionVersion} + 1`,
        updatedAt: now,
      })
      .where(
        and(
          eq(users.id, candidate.id),
          eq(users.setupTokenHash, tokenHash),
          eq(users.isActive, true),
          gt(users.setupTokenExpiresAt, now)
        )
      )
      .returning({
        id: users.id,
        email: users.email,
        name: users.name,
      });

    if (updated.length === 0) {
      return NextResponse.json(
        {
          error:
            "This setup link is invalid or has expired. Ask your Financial Manager for a new link.",
        },
        { status: 400 }
      );
    }

    invalidateJwtUserCache(updated[0].id);

    return NextResponse.json(
      {
        ok: true,
        email: updated[0].email,
        name: updated[0].name,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(
      err,
      "auth/setup POST",
      "Could not complete account setup. Please try again."
    );
  }
}
