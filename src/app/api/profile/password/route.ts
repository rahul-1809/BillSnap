import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { invalidateJwtUserCache } from "@/lib/auth";
import { BCRYPT_COST, requireRole } from "@/lib/auth-helpers";
import { handleApiError } from "@/lib/api-error";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";

const changePasswordSchema = z.object({
  currentPassword: z.string().max(128).optional(),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters.")
    .max(128, "Password is too long."),
});

export async function POST(request: Request) {
  try {
    const user = await requireRole(["DIRECTOR", "MANAGER", "ASSISTANT"]);

    const limit = await checkRateLimit(`password:user:${user.id}`, 5, 15 * 60);
    if (!limit.allowed) {
      return rateLimitResponse(
        limit.retryAfterSeconds,
        "Too many password change attempts. Please wait and try again."
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON body." },
        { status: 400 }
      );
    }

    const parsed = changePasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid password." },
        { status: 400 }
      );
    }

    const [dbUser] = await db
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);

    if (!dbUser) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    // Require current password if user already has one set (Google-only users can set one directly)
    if (dbUser.passwordHash) {
      const current = parsed.data.currentPassword ?? "";
      if (!current) {
        return NextResponse.json(
          { error: "Please enter your current password." },
          { status: 400 }
        );
      }
      const matches = await bcrypt.compare(current, dbUser.passwordHash);
      if (!matches) {
        return NextResponse.json(
          { error: "Current password is incorrect." },
          { status: 400 }
        );
      }
    }

    const newHash = await bcrypt.hash(parsed.data.newPassword, BCRYPT_COST);
    await db
      .update(users)
      .set({
        passwordHash: newHash,
        sessionVersion: sql`${users.sessionVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    invalidateJwtUserCache(user.id);

    return NextResponse.json(
      { ok: true, requireReauth: true },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(
      err,
      "profile/password POST",
      "Could not update password. Please try again."
    );
  }
}
