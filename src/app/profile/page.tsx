import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { users } from "@/db/schema";
import { NavShell } from "@/components/ui/nav-shell";
import { ProfileClient } from "@/components/profile/profile-client";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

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
    .where(eq(users.id, session.user.id))
    .limit(1);

  if (!row) {
    redirect("/login");
  }

  return (
    <NavShell user={session.user}>
      <ProfileClient
        initialProfile={{
          id: row.id,
          name: row.name,
          email: row.email,
          role: row.role,
          avatar: row.avatar,
          hasPassword: Boolean(row.passwordHash),
          hasGoogle: Boolean(row.googleId),
        }}
      />
    </NavShell>
  );
}
