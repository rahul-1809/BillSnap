import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { NavShell } from "@/components/ui/nav-shell";
import { ExportsClient } from "@/components/exports/exports-client";

export const dynamic = "force-dynamic";

export default async function ExportsPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  if (session.user.role === "ASSISTANT") {
    redirect("/submit");
  }

  return (
    <NavShell user={session.user}>
      <div className="mx-auto max-w-3xl flex flex-col gap-6">
        <header className="flex flex-col gap-1">
          <h1 className="text-3xl tracking-tight text-[var(--color-text)]">
            Export Reports
          </h1>
          <p className="text-sm sm:text-base text-[var(--color-text-muted)]">
            Download approved company expenses in Excel or CSV, with an optional
            ZIP archive of uploaded bills.
          </p>
        </header>

        <ExportsClient />
      </div>
    </NavShell>
  );
}
