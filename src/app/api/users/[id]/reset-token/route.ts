import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  RESET_TOKEN_TTL_MS,
  generateSetupToken,
  requireRole,
} from "@/lib/auth-helpers";
import { handleApiError } from "@/lib/api-error";
import { getRequiredAppOrigin } from "@/lib/env";

export const dynamic = "force-dynamic";

function buildSetupUrl(rawToken: string): string {
  const origin = getRequiredAppOrigin();
  return `${origin}/setup?token=${encodeURIComponent(rawToken)}`;
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireRole(["MANAGER"]);

    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    // Validate AUTH_URL before issuing token
    getRequiredAppOrigin();

    const [target] = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    if (!target) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (!target.isActive) {
      return NextResponse.json(
        { error: "Reactivate this user before issuing a reset link." },
        { status: 400 }
      );
    }

    const token = generateSetupToken(RESET_TOKEN_TTL_MS);

    const [updated] = await db
      .update(users)
      .set({
        setupTokenHash: token.hash,
        setupTokenExpiresAt: token.expiresAt,
        updatedAt: new Date(),
      })
      .where(and(eq(users.id, id), eq(users.isActive, true)))
      .returning({
        id: users.id,
        name: users.name,
        email: users.email,
        isActive: users.isActive,
      });

    if (!updated) {
      return NextResponse.json(
        { error: "Reactivate this user before issuing a reset link." },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        setupUrl: buildSetupUrl(token.raw),
        expiresAt: token.expiresAt,
        user: updated,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(
      err,
      "users/[id]/reset-token POST",
      "Could not generate reset link."
    );
  }
}
