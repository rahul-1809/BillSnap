import { redirect } from "next/navigation";
import { inArray } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { expenses } from "@/db/schema";
import { NavShell } from "@/components/ui/nav-shell";
import { SpendCharts } from "@/components/dashboard/spend-charts";
import { computeDashboardMetrics } from "@/lib/dashboard";

export const dynamic = "force-dynamic";

function getCurrentMonthBounds(): { from: string; to: string } {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)
  );
  return {
    from: start.toISOString().slice(0, 10),
    to: end.toISOString().slice(0, 10),
  };
}

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  if (session.user.role === "ASSISTANT") {
    redirect("/submit");
  }

  const bounds = getCurrentMonthBounds();

  const rows = await db
    .select({
      status: expenses.status,
      billDate: expenses.billDate,
      amountPaise: expenses.amountPaise,
      category: expenses.category,
    })
    .from(expenses)
    .where(inArray(expenses.status, ["APPROVED", "PENDING"]));

  const initialMetrics = computeDashboardMetrics(rows, bounds);

  return (
    <NavShell user={session.user}>
      <div className="mx-auto max-w-6xl flex flex-col gap-6">
        <header className="flex flex-col gap-1">
          <h1 className="text-3xl tracking-tight text-[var(--color-text)]">
            Expense Dashboard
          </h1>
          <p className="text-sm sm:text-base text-[var(--color-text-muted)]">
            Approved company spend, monthly trends, and pending bills for
            Granford Hospitality.
          </p>
        </header>

        <SpendCharts
          initialMetrics={initialMetrics}
          initialPreset="this-month"
          role={session.user.role}
        />
      </div>
    </NavShell>
  );
}
