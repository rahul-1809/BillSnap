import { redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { categories } from "@/db/schema";
import { NavShell } from "@/components/ui/nav-shell";
import { DirectorSubmitForm } from "@/components/expenses/director-submit-form";
import { StaffSubmitForm } from "@/components/expenses/staff-submit-form";

export const dynamic = "force-dynamic";

export default async function SubmitPage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const categoryRows = await db
    .select({ name: categories.name })
    .from(categories)
    .orderBy(asc(categories.name));

  const categoryNames = categoryRows.map((c) => c.name);
  const isDirector = session.user.role === "DIRECTOR";

  return (
    <NavShell user={session.user}>
      <div className="mx-auto max-w-2xl flex flex-col gap-5">
        <header className="flex flex-col gap-1">
          <h1 className="text-3xl tracking-tight text-[var(--color-text)]">
            Add a Bill
          </h1>
          <p className="text-sm sm:text-base text-[var(--color-text-muted)]">
            {isDirector
              ? "Snap or upload your bill, pick a category, and leave a note. Our finance team handles the rest."
              : session.user.role === "MANAGER"
                ? "Record an expense with or without a bill. Saved entries are approved immediately."
                : "Upload a bill or record a no-bill expense to send it for Manager approval."}
          </p>
        </header>

        {session.user.role === "DIRECTOR" ? (
          <DirectorSubmitForm categories={categoryNames} />
        ) : (
          <StaffSubmitForm
            role={session.user.role}
            categories={categoryNames}
          />
        )}
      </div>
    </NavShell>
  );
}
