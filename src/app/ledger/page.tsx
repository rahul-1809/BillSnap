import { redirect } from "next/navigation";
import { asc, count, desc, eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { categories, expenses, users } from "@/db/schema";
import { NavShell } from "@/components/ui/nav-shell";
import { LedgerClient } from "@/components/ledger/ledger-client";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;

export default async function LedgerPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  if (session.user.role === "ASSISTANT") {
    redirect("/review");
  }

  const isDirector = session.user.role === "DIRECTOR";
  const whereClause = isDirector ? eq(expenses.status, "APPROVED") : undefined;

  const [rows, totalResult, categoryRows] = await Promise.all([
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
      .where(whereClause)
      .orderBy(desc(expenses.billDate), desc(expenses.submittedAt))
      .limit(PAGE_SIZE),
    db.select({ total: count() }).from(expenses).where(whereClause),
    db.select({ name: categories.name }).from(categories).orderBy(asc(categories.name)),
  ]);

  const totalCount = Number(totalResult[0]?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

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
              ? "Read-only record of all approved company expenses."
              : "Complete audit log of all expenses across every status."}
          </p>
        </header>

        <LedgerClient
          initialItems={initialItems}
          initialPagination={{
            page: 1,
            limit: PAGE_SIZE,
            totalCount,
            totalPages,
            hasMore: totalPages > 1,
          }}
          categories={categoryRows.map((c) => c.name)}
          role={session.user.role}
        />
      </div>
    </NavShell>
  );
}
