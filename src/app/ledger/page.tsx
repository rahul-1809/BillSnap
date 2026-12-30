import { redirect } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { categories, expenses, users } from "@/db/schema";
import { NavShell } from "@/components/ui/nav-shell";
import { LedgerClient } from "@/components/ledger/ledger-client";

export const dynamic = "force-dynamic";

export default async function LedgerPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  if (session.user.role === "ASSISTANT") {
    redirect("/review");
  }

  const isDirector = session.user.role === "DIRECTOR";

  const [rows, categoryRows] = await Promise.all([
    db
      .select({
        id: expenses.id,
        status: expenses.status,
        hasBill: expenses.hasBill,
        billDate: expenses.billDate,
        vendorName: expenses.vendorName,
        amountPaise: expenses.amountPaise,
        category: expenses.category,
        notes: expenses.notes,
        submittedAt: expenses.submittedAt,
        submittedByName: users.name,
        submittedByRole: users.role,
      })
      .from(expenses)
      .innerJoin(users, eq(expenses.submittedById, users.id))
      .where(isDirector ? eq(expenses.status, "APPROVED") : undefined)
      .orderBy(desc(expenses.billDate), desc(expenses.submittedAt))
      .limit(500),
    db.select({ name: categories.name }).from(categories).orderBy(asc(categories.name)),
  ]);

  const initialItems = rows.map((row) => ({
    ...row,
    submittedAt: row.submittedAt.toISOString(),
  }));

  return (
    <NavShell user={session.user}>
      <div className="mx-auto max-w-6xl flex flex-col gap-5">
        <header className="flex flex-col gap-1">
          <h1 className="text-3xl tracking-tight text-[var(--color-text)]">
            Company Ledger
          </h1>
          <p className="text-sm sm:text-base text-[var(--color-text-muted)]">
            {isDirector
              ? "Read-only record of all approved Granford Hospitality expenses."
              : "Complete audit log of all expenses across every status."}
          </p>
        </header>

        <LedgerClient
          initialItems={initialItems}
          categories={categoryRows.map((c) => c.name)}
          role={session.user.role}
        />
      </div>
    </NavShell>
  );
}
