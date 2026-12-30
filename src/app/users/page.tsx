import { redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { users } from "@/db/schema";
import { NavShell } from "@/components/ui/nav-shell";
import { UsersManager } from "@/components/users/users-manager";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  if (session.user.role !== "MANAGER") {
    redirect(session.user.role === "ASSISTANT" ? "/review" : "/dashboard");
  }

  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      isActive: users.isActive,
      passwordHash: users.passwordHash,
      googleId: users.googleId,
      setupTokenExpiresAt: users.setupTokenExpiresAt,
      createdAt: users.createdAt,
    })
    .from(users)
    .orderBy(asc(users.createdAt));

  const initialUsers = rows.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    isActive: u.isActive,
    hasPassword: Boolean(u.passwordHash),
    hasGoogle: Boolean(u.googleId),
    setupTokenExpiresAt: u.setupTokenExpiresAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
  }));

  return (
    <NavShell user={session.user}>
      <UsersManager
        initialUsers={initialUsers}
        currentUserId={session.user.id}
      />
    </NavShell>
  );
}
