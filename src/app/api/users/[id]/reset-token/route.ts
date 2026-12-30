import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  AuthError,
  generateSetupToken,
  requireRole,
} from "@/lib/auth-helpers";

export const dynamic = "force-dynamic";

function buildSetupUrl(request: Request, rawToken: string): string {
  const configuredOrigin = process.env.AUTH_URL?.replace(/\/$/, "");
  const requestOrigin = new URL(request.url).origin;
  const origin = configuredOrigin || requestOrigin;
  return `${origin}/setup?token=${encodeURIComponent(rawToken)}`;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireRole(["MANAGER"]);
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
  }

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

  const token = generateSetupToken();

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

  return NextResponse.json({
    setupUrl: buildSetupUrl(request, token.raw),
    expiresAt: token.expiresAt,
    user: updated,
  });
}
