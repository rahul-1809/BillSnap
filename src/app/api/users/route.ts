import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  INVITE_TOKEN_TTL_MS,
  canInviteRole,
  generateSetupToken,
  requireRole,
} from "@/lib/auth-helpers";
import { handleApiError, isUniqueViolation } from "@/lib/api-error";
import { getRequiredAppOrigin } from "@/lib/env";

export const dynamic = "force-dynamic";

const inviteUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  role: z.enum(["DIRECTOR", "MANAGER", "ASSISTANT"]),
});

function buildSetupUrl(rawToken: string): string {
  const origin = getRequiredAppOrigin();
  return `${origin}/setup?token=${encodeURIComponent(rawToken)}`;
}

export async function GET() {
  try {
    await requireRole(["MANAGER"]);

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
  } catch (err) {
    return handleApiError(err, "users GET", "Could not load users.");
  }
}

export async function POST(request: Request) {
  try {
    await requireRole(["MANAGER"]);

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

    // Validate AUTH_URL before creating user so we never generate unusable links
    getRequiredAppOrigin();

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

    const token = generateSetupToken(INVITE_TOKEN_TTL_MS);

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

    const setupUrl = buildSetupUrl(token.raw);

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
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(err, "users POST", "Could not invite user.");
  }
}
