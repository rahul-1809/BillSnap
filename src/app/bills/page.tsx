import Link from "next/link";
import { redirect } from "next/navigation";
import { and, count, desc, eq, ne } from "drizzle-orm";
import { Camera, CheckCircle } from "@phosphor-icons/react/dist/ssr";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { expenses } from "@/db/schema";
import { NavShell } from "@/components/ui/nav-shell";
import { MyBillsList } from "@/components/expenses/my-bills-list";

export const dynamic = "force-dynamic";

export default async function BillsPage({
  searchParams,
}: {
  searchParams: Promise<{ submitted?: string }>;
}) {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const params = await searchParams;
  const justSubmitted = params.submitted === "1";

  const PAGE_SIZE = 20;
  const whereClause = and(
    eq(expenses.submittedById, session.user.id),
    ne(expenses.status, "DELETED")
  );

  const [rows, totalResult] = await Promise.all([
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
        fileName: expenses.fileName,
        decisionReason: expenses.decisionReason,
        submittedAt: expenses.submittedAt,
      })
      .from(expenses)
      .where(whereClause)
      .orderBy(desc(expenses.submittedAt))
      .limit(PAGE_SIZE),
    db.select({ total: count() }).from(expenses).where(whereClause),
  ]);

  const totalCount = Number(totalResult[0]?.total ?? 0);

  const bills = rows.map((row) => ({
    ...row,
    submittedAt: row.submittedAt.toISOString(),
  }));

  return (
    <NavShell user={session.user}>
      <div className="mx-auto max-w-3xl flex flex-col gap-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h1 className="text-3xl tracking-tight text-[var(--color-text)]">
              My Bills
            </h1>
            <p className="text-sm sm:text-base text-[var(--color-text-muted)]">
              Track the status of bills and expenses you have submitted.
            </p>
          </div>
          <Link
            href="/submit"
            className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-[var(--radius-md)] bg-[var(--color-primary)] px-4 py-2.5 text-sm font-medium text-[var(--color-on-primary)] hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            <Camera size={18} weight="regular" aria-hidden="true" />
            Add Bill
          </Link>
        </header>

        {justSubmitted ? (
          <div
            role="status"
            className="flex items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-success)]/25 bg-[var(--color-success-bg)] px-4 py-3 text-sm font-medium text-[var(--color-success)]"
          >
            <CheckCircle size={20} weight="fill" aria-hidden="true" />
            <span>
              {session.user.role === "MANAGER"
                ? "Expense saved and approved."
                : "Bill submitted successfully. It is now pending review."}
            </span>
          </div>
        ) : null}

        <MyBillsList
          bills={bills}
          role={session.user.role}
          totalCount={totalCount}
          pageSize={PAGE_SIZE}
        />
      </div>
    </NavShell>
  );
}
