import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, gte, lte, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { requireRole } from "@/lib/auth-helpers";
import { handleApiError } from "@/lib/api-error";
import { getRequiredAppOrigin } from "@/lib/env";
import { db } from "@/db";
import { expenses, users } from "@/db/schema";
import { isValidCalendarDate } from "@/lib/expense-schemas";
import { getBillObjectBuffer } from "@/lib/r2";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import {
  buildExportRows,
  generateCsv,
  generateHtmlReport,
  generateXlsxBuffer,
  generateZipBuffer,
  type ZipBillFile,
} from "@/lib/exports";

export const runtime = "nodejs";

function buildFileSlug(from: string | null, to: string | null): string {
  if (from && to) return `${from}_to_${to}`;
  if (from) return `from_${from}`;
  if (to) return `until_${to}`;
  return "all";
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireRole(["DIRECTOR", "MANAGER"]);

    const { searchParams } = new URL(request.url);
    const fromParam = searchParams.get("from")?.trim() || null;
    const toParam = searchParams.get("to")?.trim() || null;
    const formatParam = (searchParams.get("format") || "xlsx").toLowerCase();
    const includeFiles =
      formatParam !== "html" && searchParams.get("includeFiles") === "true";

    const limit = await checkRateLimit(
      includeFiles ? `export:zip:user:${user.id}` : `export:data:user:${user.id}`,
      includeFiles ? 5 : 20,
      5 * 60
    );
    if (!limit.allowed) {
      return rateLimitResponse(
        limit.retryAfterSeconds,
        "Export limit reached. Please wait a few minutes and try again."
      );
    }

    if (
      formatParam !== "xlsx" &&
      formatParam !== "csv" &&
      formatParam !== "html"
    ) {
      return NextResponse.json(
        { error: "Invalid export format. Use 'xlsx', 'csv', or 'html'." },
        { status: 400 }
      );
    }

    if (fromParam && !isValidCalendarDate(fromParam)) {
      return NextResponse.json(
        { error: "Invalid 'from' date. Use YYYY-MM-DD." },
        { status: 400 }
      );
    }

    if (toParam && !isValidCalendarDate(toParam)) {
      return NextResponse.json(
        { error: "Invalid 'to' date. Use YYYY-MM-DD." },
        { status: 400 }
      );
    }

    if (fromParam && toParam && fromParam > toParam) {
      return NextResponse.json(
        { error: "'From' date cannot be after 'To' date." },
        { status: 400 }
      );
    }

    const requestOrigin = getRequiredAppOrigin();

    const conditions: SQL[] = [eq(expenses.status, "APPROVED")];
    if (fromParam) {
      conditions.push(gte(expenses.billDate, fromParam));
    }
    if (toParam) {
      conditions.push(lte(expenses.billDate, toParam));
    }

    const submitter = alias(users, "submitter");
    const reviewer = alias(users, "reviewer");

    const rawRows = await db
      .select({
        id: expenses.id,
        billDate: expenses.billDate,
        vendorName: expenses.vendorName,
        category: expenses.category,
        amountPaise: expenses.amountPaise,
        notes: expenses.notes,
        status: expenses.status,
        submittedBy: submitter.name,
        reviewedBy: reviewer.name,
        reviewedAt: expenses.reviewedAt,
        hasBill: expenses.hasBill,
        fileName: expenses.fileName,
        fileKey: expenses.fileKey,
      })
      .from(expenses)
      .innerJoin(submitter, eq(expenses.submittedById, submitter.id))
      .leftJoin(reviewer, eq(expenses.reviewedById, reviewer.id))
      .where(and(...conditions))
      .orderBy(asc(expenses.billDate), asc(expenses.submittedAt));

    const exportRows = buildExportRows(rawRows);
    const slug = buildFileSlug(fromParam, toParam);
    const dataFileName = `billsnap-expenses-${slug}.${formatParam}`;

    const rangeLabel =
      fromParam && toParam
        ? `${fromParam} to ${toParam}`
        : fromParam
          ? `From ${fromParam}`
          : toParam
            ? `Up to ${toParam}`
            : "All dates";

    const dataBuffer =
      formatParam === "csv"
        ? Buffer.from(generateCsv(exportRows), "utf8")
        : formatParam === "html"
          ? Buffer.from(
              generateHtmlReport(exportRows, {
                baseUrl: requestOrigin,
                rangeLabel,
              }),
              "utf8"
            )
          : await generateXlsxBuffer(exportRows, {
              baseUrl: requestOrigin,
              useRelativeFileLinks: includeFiles,
              rangeLabel,
            });

    if (includeFiles) {
      const billFiles: ZipBillFile[] = [];
      const missingFiles: string[] = [];
      for (const row of exportRows) {
        if (row.billFileName && row.fileKey) {
          try {
            const buffer = await getBillObjectBuffer(row.fileKey);
            billFiles.push({ name: row.billFileName, buffer });
          } catch (fetchErr) {
            console.error(
              `Failed to fetch bill file from R2 for export (${row.billFileName}):`,
              fetchErr
            );
            missingFiles.push(row.billFileName);
          }
        }
      }

      const zipBuffer = await generateZipBuffer({
        dataFileName,
        dataBuffer,
        billFiles,
        missingFiles,
      });
      const zipName = `billsnap-expenses-${slug}.zip`;

      const headers: Record<string, string> = {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${zipName}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      };
      if (missingFiles.length > 0) {
        headers["X-BillSnap-Missing-Files"] = String(missingFiles.length);
      }

      return new NextResponse(new Uint8Array(zipBuffer), {
        status: 200,
        headers,
      });
    }

    const contentType =
      formatParam === "csv"
        ? "text/csv; charset=utf-8"
        : formatParam === "html"
          ? "text/html; charset=utf-8"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    const headers: Record<string, string> = {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${dataFileName}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    };
    if (formatParam === "html") {
      headers["Content-Security-Policy"] = "sandbox";
    }

    return new NextResponse(new Uint8Array(dataBuffer), {
      status: 200,
      headers,
    });
  } catch (err) {
    return handleApiError(
      err,
      "exports GET",
      "Could not generate export file."
    );
  }
}
