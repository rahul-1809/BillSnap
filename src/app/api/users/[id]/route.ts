import { NextResponse } from "next/server";
import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { invalidateJwtUserCache } from "@/lib/auth";
import { canInviteRole, requireRole } from "@/lib/auth-helpers";
import { handleApiError, isUniqueViolation } from "@/lib/api-error";

export const dynamic = "force-dynamic";

const updateUserSchema = z.object({
  isActive: z.boolean(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireRole(["MANAGER"]);

    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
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

    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request body" },
        { status: 400 }
      );
    }

    const { isActive } = parsed.data;

    // Prevent manager from deactivating their own account
    if (id === actor.id && !isActive) {
      return NextResponse.json(
        { error: "You cannot deactivate your own account." },
        { status: 400 }
      );
    }

    const [target] = await db
      .select({
        id: users.id,
        role: users.role,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    if (!target) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Enforce single active Financial Manager when reactivating a MANAGER
    if (isActive && target.role === "MANAGER" && !target.isActive) {
      const otherActiveManagers = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.role, "MANAGER"),
            eq(users.isActive, true),
            ne(users.id, id)
          )
        )
        .limit(1);

      if (!canInviteRole("MANAGER", otherActiveManagers.length > 0)) {
        return NextResponse.json(
          { error: "Only one active Financial Manager is allowed." },
          { status: 409 }
        );
      }
    }

    let updated;
    try {
      const updateValues = isActive
        ? {
            isActive: true,
            updatedAt: new Date(),
          }
        : {
            isActive: false,
            setupTokenHash: null,
            setupTokenExpiresAt: null,
            sessionVersion: sql`${users.sessionVersion} + 1`,
            updatedAt: new Date(),
          };

      const [row] = await db
        .update(users)
        .set(updateValues)
        .where(eq(users.id, id))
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
      updated = row;
    } catch (err) {
      if (isUniqueViolation(err)) {
        return NextResponse.json(
          { error: "Only one active Financial Manager is allowed." },
          { status: 409 }
        );
      }
      throw err;
    }

    invalidateJwtUserCache(id);

    return NextResponse.json({ user: updated });
  } catch (err) {
    return handleApiError(err, "users/[id] PATCH", "Could not update user.");
  }
}
