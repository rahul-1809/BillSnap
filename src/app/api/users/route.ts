import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  AuthError,
  canInviteRole,
  generateSetupToken,
  requireRole,
} from "@/lib/auth-helpers";

export const dynamic = "force-dynamic";

const inviteUserSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  role: z.enum(["DIRECTOR", "MANAGER", "ASSISTANT"]),
});

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { code?: unknown; cause?: { code?: unknown } };
  return record.code === "23505" || record.cause?.code === "23505";
}

function buildSetupUrl(request: Request, rawToken: string): string {
  const configuredOrigin = process.env.AUTH_URL?.replace(/\/$/, "");
  const requestOrigin = new URL(request.url).origin;
  const origin = configuredOrigin || requestOrigin;
  return `${origin}/setup?token=${encodeURIComponent(rawToken)}`;
}

export async function GET() {
  try {
    await requireRole(["MANAGER"]);
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      isActive: users.isActive,
      hasPassword: users.passwordHash,
      hasGoogle: users.googleId,
      setupTokenExpiresAt: users.setupTokenExpiresAt,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
    })
    .from(users)
    .orderBy(asc(users.createdAt));

  return NextResponse.json({
    users: rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      isActive: u.isActive,
      hasPassword: Boolean(u.hasPassword),
      hasGoogle: Boolean(u.hasGoogle),
      setupTokenExpiresAt: u.setupTokenExpiresAt,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    })),
  });
}

export async function POST(request: Request) {
  try {
    await requireRole(["MANAGER"]);
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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

  const parsed = inviteUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Please check your inputs",
      },
      { status: 400 }
    );
  }

  const { name, email, role } = parsed.data;

  // Check if email already exists
  const existingEmail = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (existingEmail.length > 0) {
    return NextResponse.json(
      { error: "A user with this email already exists." },
      { status: 409 }
    );
  }

  // Enforce single active Financial Manager
  const activeManagers = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "MANAGER"), eq(users.isActive, true)))
    .limit(1);

  if (!canInviteRole(role, activeManagers.length > 0)) {
    return NextResponse.json(
      {
        error:
          "Only one active Financial Manager is allowed. Deactivate the current manager first.",
      },
      { status: 409 }
    );
  }

  const token = generateSetupToken();

  let created;
  try {
    const [row] = await db
      .insert(users)
      .values({
        name,
        email,
        role,
        passwordHash: null,
        setupTokenHash: token.hash,
        setupTokenExpiresAt: token.expiresAt,
        isActive: true,
      })
      .returning({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        isActive: users.isActive,
        setupTokenExpiresAt: users.setupTokenExpiresAt,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      });
    created = row;
  } catch (err) {
    if (isUniqueViolation(err)) {
      return NextResponse.json(
        {
          error:
            role === "MANAGER"
              ? "A user with this email already exists, or an active Financial Manager already exists."
              : "A user with this email already exists.",
        },
        { status: 409 }
      );
    }
    throw err;
  }

  const setupUrl = buildSetupUrl(request, token.raw);

  return NextResponse.json(
    {
      user: {
        ...created,
        hasPassword: false,
        hasGoogle: false,
      },
      setupUrl,
      expiresAt: token.expiresAt,
    },
    { status: 201 }
  );
}
