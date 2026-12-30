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
      id: expenses.id,
      status: expenses.status,
      billDate: expenses.billDate,
      amountPaise: expenses.amountPaise,
      aiAmountPaise: expenses.aiAmountPaise,
      vendorName: expenses.vendorName,
      category: expenses.category,
    })
    .from(expenses)
    .where(inArray(expenses.status, ["APPROVED", "PENDING"]));

  const initialMetrics = computeDashboardMetrics(rows, bounds);

  return (
    <NavShell user={session.user}>
      <div className="mx-auto max-w-6xl">
        <SpendCharts
          initialMetrics={initialMetrics}
          initialPreset="this-month"
          role={session.user.role}
        />
      </div>
    </NavShell>
  );
}
