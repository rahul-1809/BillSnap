import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { hashSetupToken } from "@/lib/auth-helpers";

const setupSchema = z.object({
  token: z.string().trim().min(10, "Invalid setup link"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password is too long"),
});

export async function POST(request: Request) {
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
  const passwordHash = await bcrypt.hash(password, 12);
  const now = new Date();

  const updated = await db
    .update(users)
    .set({
      passwordHash,
      setupTokenHash: null,
      setupTokenExpiresAt: null,
      updatedAt: now,
    })
    .where(
      and(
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

  return NextResponse.json({
    ok: true,
    email: updated[0].email,
    name: updated[0].name,
  });
}
