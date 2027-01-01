import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { invalidateJwtUserCache } from "@/lib/auth";
import { requireRole } from "@/lib/auth-helpers";
import { handleApiError } from "@/lib/api-error";
import { isValidAvatarId } from "@/lib/avatars";

export const dynamic = "force-dynamic";

const updateProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(80, "Name must be 80 characters or fewer.")
    .optional(),
  avatar: z.string().trim().nullable().optional(),
});

export async function GET() {
  try {
    const user = await requireRole(["DIRECTOR", "MANAGER", "ASSISTANT"]);

    const [row] = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        avatar: users.avatar,
        passwordHash: users.passwordHash,
        googleId: users.googleId,
      })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);

    if (!row) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json({
      profile: {
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        avatar: row.avatar,
        hasPassword: Boolean(row.passwordHash),
        hasGoogle: Boolean(row.googleId),
      },
    });
  } catch (err) {
    return handleApiError(err, "profile GET", "Could not load profile.");
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireRole(["DIRECTOR", "MANAGER", "ASSISTANT"]);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON body." },
        { status: 400 }
      );
    }

    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid profile data." },
        { status: 400 }
      );
    }

    const updates: { name?: string; avatar?: string | null; updatedAt: Date } = {
      updatedAt: new Date(),
    };

    if (parsed.data.name !== undefined) {
      updates.name = parsed.data.name;
    }

    if (parsed.data.avatar !== undefined) {
      if (parsed.data.avatar === null || parsed.data.avatar === "") {
        updates.avatar = null;
      } else if (!isValidAvatarId(parsed.data.avatar)) {
        return NextResponse.json(
          { error: "Please choose one of the available avatars." },
          { status: 400 }
        );
      } else {
        updates.avatar = parsed.data.avatar;
      }
    }

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, user.id))
      .returning({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        avatar: users.avatar,
      });

    if (!updated) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    invalidateJwtUserCache(user.id);

    return NextResponse.json({ profile: updated });
  } catch (err) {
    return handleApiError(err, "profile PATCH", "Could not update profile.");
  }
}
