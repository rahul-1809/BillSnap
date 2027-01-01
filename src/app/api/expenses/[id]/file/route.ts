import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { expenses, users } from "@/db/schema";
import { requireRole } from "@/lib/auth-helpers";
import { handleApiError } from "@/lib/api-error";
import { canViewExpense } from "@/lib/expense-access";
import { getSignedBillUrl } from "@/lib/r2";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const sessionUser = await requireRole(["DIRECTOR", "MANAGER", "ASSISTANT"]);

    const { id } = await context.params;
    if (!UUID_REGEX.test(id)) {
      return NextResponse.json({ error: "Expense not found" }, { status: 404 });
    }

    const [row] = await db
      .select({
        submittedById: expenses.submittedById,
        submittedByRole: users.role,
        reviewedById: expenses.reviewedById,
        status: expenses.status,
        fileKey: expenses.fileKey,
        fileName: expenses.fileName,
        fileMimeType: expenses.fileMimeType,
      })
      .from(expenses)
      .innerJoin(users, eq(expenses.submittedById, users.id))
      .where(eq(expenses.id, id))
      .limit(1);

    if (!row || !row.fileKey) {
      return NextResponse.json(
        { error: "Bill file not found" },
        { status: 404 }
      );
    }

    if (
      !canViewExpense(sessionUser, {
        submittedById: row.submittedById,
        submittedByRole: row.submittedByRole,
        reviewedById: row.reviewedById,
        status: row.status,
      })
    ) {
      return NextResponse.json(
        { error: "You do not have permission to view this bill file" },
        { status: 403 }
      );
    }

    const params = new URL(request.url).searchParams;
    const download = params.get("download") === "1";

    const url = await getSignedBillUrl(row.fileKey, 300, {
      contentType: row.fileMimeType,
      fileName: row.fileName,
      download,
    });

    const securityHeaders = {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    };

    if (params.get("mode") === "json") {
      return NextResponse.json({ url }, { headers: securityHeaders });
    }

    return NextResponse.redirect(url, {
      status: 302,
      headers: securityHeaders,
    });
  } catch (err) {
    return handleApiError(
      err,
      "expenses/[id]/file GET",
      "Could not access bill file. Please try again."
    );
  }
}
