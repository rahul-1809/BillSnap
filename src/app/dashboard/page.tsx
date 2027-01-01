import { redirect } from "next/navigation";
import { inArray } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { expenses } from "@/db/schema";
import { NavShell } from "@/components/ui/nav-shell";
import { SpendCharts } from "@/components/dashboard/spend-charts";
import { computeDashboardMetrics } from "@/lib/dashboard";
import { getCurrentIstMonthBounds } from "@/lib/date";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  if (session.user.role === "ASSISTANT") {
    redirect("/submit");
  }

  const bounds = getCurrentIstMonthBounds();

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
