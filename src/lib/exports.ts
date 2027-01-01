import { ZipArchive } from "archiver";
import ExcelJS from "exceljs";
import type { ExpenseStatus } from "@/db/schema";
import { formatInr } from "@/lib/money";

export interface ExportSourceExpense {
  id: string;
  billDate: string | null;
  vendorName: string | null;
  category: string;
  amountPaise: number | null;
  notes: string;
  status: ExpenseStatus;
  submittedBy: string;
  reviewedBy: string | null;
  reviewedAt: Date | string | null;
  hasBill: boolean;
  fileName: string | null;
  fileKey: string | null;
}

export interface ExportRow {
  expenseId: string;
  billDate: string;
  vendorName: string;
  category: string;
  amountPaise: number;
  amountInr: number;
  amountFormatted: string;
  notes: string;
  status: string;
  submittedBy: string;
  reviewedBy: string;
  reviewedAt: string;
  billFileName: string;
  fileKey: string | null;
}

export interface GenerateXlsxOptions {
  /** Base app URL for standalone Excel hyperlinks (e.g. https://billsnap-web-production.up.railway.app). */
  baseUrl?: string;
  /** When bundling inside a ZIP with `bills/`, use relative links (`bills/<name>`). */
  useRelativeFileLinks?: boolean;
  /** Optional date range label shown on the Money Flow sheet. */
  rangeLabel?: string;
}

const EXPORT_HEADERS = [
  "Bill Date",
  "Vendor",
  "Category",
  "Amount (INR)",
  "Amount (Formatted)",
  "Notes",
  "Status",
  "Submitted By",
  "Reviewed By",
  "Reviewed At",
  "Bill File",
] as const;

function sanitizeBaseName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "bill";
  const lastDot = base.lastIndexOf(".");
  const rawStem = lastDot > 0 ? base.slice(0, lastDot) : base;
  const rawExt = lastDot > 0 ? base.slice(lastDot + 1) : "";

  const stem = rawStem
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);

  const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10);
  const safeStem = stem || "bill";
  return ext ? `${safeStem}.${ext}` : safeStem;
}

function makeUniqueBillFileName(
  expense: ExportSourceExpense,
  usedNames: Set<string>
): string {
  const shortId = expense.id.replace(/[^a-z0-9]/gi, "").slice(0, 8) || "item";
  const datePrefix = expense.billDate ?? "undated";
  const baseFile = sanitizeBaseName(
    expense.fileName || expense.fileKey || `bill-${shortId}`
  );

  let candidate = `${datePrefix}_${shortId}_${baseFile}`;
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const dotIdx = baseFile.lastIndexOf(".");
    if (dotIdx > 0) {
      candidate = `${datePrefix}_${shortId}_${baseFile.slice(0, dotIdx)}-${counter}${baseFile.slice(dotIdx)}`;
    } else {
      candidate = `${datePrefix}_${shortId}_${baseFile}-${counter}`;
    }
    counter += 1;
  }

  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function formatReviewedAt(value: Date | string | null): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString();
}

export function buildExportRows(expenses: ExportSourceExpense[]): ExportRow[] {
  const usedNames = new Set<string>();

  return expenses.map((expense) => {
    const paise =
      typeof expense.amountPaise === "number" &&
      Number.isFinite(expense.amountPaise)
        ? expense.amountPaise
        : 0;

    const includeFile = Boolean(expense.hasBill && expense.fileKey);
    const billFileName = includeFile
      ? makeUniqueBillFileName(expense, usedNames)
      : "";

    return {
      expenseId: expense.id,
      billDate: expense.billDate ?? "",
      vendorName: expense.vendorName ?? "",
      category: expense.category,
      amountPaise: paise,
      amountInr: paise / 100,
      amountFormatted: formatInr(paise),
      notes: expense.notes ?? "",
      status: expense.status,
      submittedBy: expense.submittedBy,
      reviewedBy: expense.reviewedBy ?? "",
      reviewedAt: formatReviewedAt(expense.reviewedAt),
      billFileName,
      fileKey: includeFile ? expense.fileKey : null,
    };
  });
}

/**
 * Neutralizes spreadsheet formula injection on text cells starting with
 * optional whitespace followed by =, +, -, @, or starting with tab, CR, or LF.
 */
export function neutralizeCsvFormula(value: string): string {
  if (/^\s*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

function escapeCsvCell(value: string | number): string {
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "0";
  }

  const safe = neutralizeCsvFormula(value);
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function generateCsv(rows: ExportRow[]): string {
  const headerLine = EXPORT_HEADERS.map((h) => escapeCsvCell(h)).join(",");
  const dataLines = rows.map((row) =>
    [
      row.billDate,
      row.vendorName,
      row.category,
      row.amountInr,
      row.amountFormatted,
      row.notes,
      row.status,
      row.submittedBy,
      row.reviewedBy,
      row.reviewedAt,
      row.billFileName,
    ]
      .map(escapeCsvCell)
      .join(",")
  );

  return [headerLine, ...dataLines].join("\r\n");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Generates a self-contained mobile-friendly HTML report where tapping any bill link
 * directly opens the receipt image/PDF in BillSnap without needing to unzip on mobile.
 */
export function generateHtmlReport(
  rows: ExportRow[],
  options: { baseUrl?: string; rangeLabel?: string } = {}
): string {
  const cleanBaseUrl = (options.baseUrl ?? "").replace(/\/+$/, "");
  const totalPaise = rows.reduce(
    (sum, r) => sum + (Number.isFinite(r.amountPaise) ? r.amountPaise : 0),
    0
  );
  const avgPaise = rows.length > 0 ? Math.round(totalPaise / rows.length) : 0;

  const categoryTotals = new Map<string, number>();
  for (const r of rows) {
    const key = r.category.trim() || "Uncategorized";
    categoryTotals.set(
      key,
      (categoryTotals.get(key) ?? 0) + (Number.isFinite(r.amountPaise) ? r.amountPaise : 0)
    );
  }
  const catList = Array.from(categoryTotals.entries()).sort((a, b) => b[1] - a[1]);

  const catHtml = catList
    .map(([cat, paise]) => {
      const pct = totalPaise > 0 ? Math.round((paise / totalPaise) * 1000) / 10 : 0;
      return `<div class="bar-row">
        <div class="bar-head"><span>${escapeHtml(cat)}</span><span>${escapeHtml(formatInr(paise))} · ${pct}%</span></div>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.max(pct, 2)}%"></div></div>
      </div>`;
    })
    .join("\n");

  const tableRowsHtml = rows
    .map((r) => {
      const href = r.billFileName
        ? cleanBaseUrl
          ? `${cleanBaseUrl}/api/expenses/${encodeURIComponent(r.expenseId)}/file`
          : `/api/expenses/${encodeURIComponent(r.expenseId)}/file`
        : "";
      const fileCell = href
        ? `<a class="file-link" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">Open bill</a>`
        : `<span class="muted">—</span>`;
      return `<tr>
        <td data-label="Date">${escapeHtml(r.billDate || "—")}</td>
        <td data-label="Vendor"><strong>${escapeHtml(r.vendorName || r.category)}</strong>${
          r.notes ? `<div class="sub">${escapeHtml(r.notes)}</div>` : ""
        }</td>
        <td data-label="Category"><span class="pill">${escapeHtml(r.category)}</span></td>
        <td data-label="Submitted by">${escapeHtml(r.submittedBy)}</td>
        <td data-label="Amount" class="num">${escapeHtml(r.amountFormatted)}</td>
        <td data-label="Bill File">${fileCell}</td>
      </tr>`;
    })
    .join("\n");

  const rangeText = escapeHtml(options.rangeLabel || "All dates");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>BillSnap Expense Report (${rangeText})</title>
<style>
  :root { --bg:#F7F7F5; --surface:#FFFFFF; --primary:#1B1B1B; --muted:#575856; --border:#EAEAEA; --teal:#09515E; --gold:#AA8453; }
  * { box-sizing:border-box; }
  body { margin:0; padding:20px; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:var(--bg); color:var(--primary); line-height:1.45; }
  .wrap { max-width:980px; margin:0 auto; display:flex; flex-direction:column; gap:18px; }
  header { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; }
  h1 { margin:0; font-size:26px; letter-spacing:-0.02em; }
  .sub { font-size:12px; color:var(--muted); margin-top:2px; }
  .print-btn { border:1px solid var(--primary); background:var(--primary); color:#fff; padding:10px 16px; border-radius:10px; font-size:14px; font-weight:600; cursor:pointer; }
  .kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:12px; }
  .card { background:var(--surface); border:1px solid var(--border); border-radius:14px; padding:16px; }
  .kpi-label { font-size:11px; text-transform:uppercase; letter-spacing:0.06em; color:var(--muted); font-weight:600; }
  .kpi-val { font-size:22px; font-weight:700; margin-top:6px; font-variant-numeric:tabular-nums; }
  .bars { display:flex; flex-direction:column; gap:10px; margin-top:10px; }
  .bar-head { display:flex; justify-content:space-between; font-size:13px; margin-bottom:4px; font-variant-numeric:tabular-nums; }
  .bar-track { height:8px; border-radius:99px; background:#F1F0EC; overflow:hidden; }
  .bar-fill { height:100%; border-radius:99px; background:var(--teal); }
  table { width:100%; border-collapse:collapse; font-size:13px; }
  th { text-align:left; font-size:11px; text-transform:uppercase; letter-spacing:0.05em; color:var(--muted); padding:10px 12px; border-bottom:2px solid var(--gold); background:#F7F7F5; }
  td { padding:12px; border-bottom:1px solid var(--border); vertical-align:top; }
  .num { text-align:right; font-weight:600; white-space:nowrap; font-variant-numeric:tabular-nums; }
  .pill { display:inline-block; padding:2px 8px; border-radius:99px; background:#F1F0EC; font-size:12px; }
  .file-link { display:inline-block; padding:6px 12px; border-radius:8px; background:#E6F2F3; color:var(--teal); font-weight:600; text-decoration:none; white-space:nowrap; }
  .muted { color:var(--muted); }
  @media (max-width:640px) {
    body { padding:12px; }
    thead { display:none; }
    tr { display:block; border:1px solid var(--border); border-radius:12px; padding:10px; margin-bottom:10px; background:#fff; }
    td { display:flex; justify-content:space-between; gap:12px; border:none; padding:5px 4px; text-align:right; }
    td::before { content:attr(data-label); font-weight:600; font-size:11px; text-transform:uppercase; color:var(--muted); text-align:left; }
  }
  @media print { .print-btn { display:none; } body { background:#fff; padding:0; } }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1>BillSnap Expense Report</h1>
      <div class="sub">Approved expenses · ${rangeText}</div>
    </div>
    <button class="print-btn" onclick="window.print()">Print / Save PDF</button>
  </header>

  <section class="kpis">
    <div class="card" style="border-top:3px solid var(--teal)"><div class="kpi-label">Total Approved</div><div class="kpi-val">${escapeHtml(formatInr(totalPaise))}</div></div>
    <div class="card" style="border-top:3px solid var(--gold)"><div class="kpi-label">Approved Bills</div><div class="kpi-val">${rows.length}</div></div>
    <div class="card"><div class="kpi-label">Avg. Bill Size</div><div class="kpi-val">${escapeHtml(formatInr(avgPaise))}</div></div>
  </section>

  ${catHtml ? `<section class="card"><div class="kpi-label">Spend by Category</div><div class="bars">${catHtml}</div></section>` : ""}

  <section class="card" style="padding:0;overflow:hidden">
    <table>
      <thead><tr><th>Date</th><th>Vendor / Notes</th><th>Category</th><th>Submitted by</th><th style="text-align:right">Amount</th><th>Bill File</th></tr></thead>
      <tbody>${tableRowsHtml || `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:24px">No approved expenses in this range.</td></tr>`}</tbody>
    </table>
  </section>
  <div class="sub" style="text-align:center">Sign in to BillSnap to open private bill photos and PDFs.</div>
</div>
</body>
</html>`;
}

function buildVisualBar(ratio: number, width = 18): string {
  const clamped = Math.max(0, Math.min(1, ratio));
  const filled = clamped > 0 ? Math.max(1, Math.round(clamped * width)) : 0;
  return "█".repeat(filled) + "░".repeat(Math.max(0, width - filled));
}

export async function generateXlsxBuffer(
  rows: ExportRow[],
  options: GenerateXlsxOptions = {}
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "BillSnap";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Expenses", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  sheet.columns = [
    { header: EXPORT_HEADERS[0], key: "billDate", width: 14 },
    { header: EXPORT_HEADERS[1], key: "vendorName", width: 24 },
    { header: EXPORT_HEADERS[2], key: "category", width: 20 },
    { header: EXPORT_HEADERS[3], key: "amountInr", width: 16 },
    { header: EXPORT_HEADERS[4], key: "amountFormatted", width: 18 },
    { header: EXPORT_HEADERS[5], key: "notes", width: 32 },
    { header: EXPORT_HEADERS[6], key: "status", width: 12 },
    { header: EXPORT_HEADERS[7], key: "submittedBy", width: 20 },
    { header: EXPORT_HEADERS[8], key: "reviewedBy", width: 20 },
    { header: EXPORT_HEADERS[9], key: "reviewedAt", width: 24 },
    { header: EXPORT_HEADERS[10], key: "billFileName", width: 34 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1B1B1B" },
  };
  headerRow.alignment = { vertical: "middle", horizontal: "left" };
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.border = {
      bottom: { style: "medium", color: { argb: "FFAA8453" } },
    };
  });

  const cleanBaseUrl = (options.baseUrl ?? "").replace(/\/+$/, "");

  for (const row of rows) {
    const added = sheet.addRow({
      billDate: row.billDate,
      vendorName: row.vendorName,
      category: row.category,
      amountInr: row.amountInr,
      amountFormatted: row.amountFormatted,
      notes: row.notes,
      status: row.status,
      submittedBy: row.submittedBy,
      reviewedBy: row.reviewedBy,
      reviewedAt: row.reviewedAt,
      billFileName: row.billFileName,
    });
    added.alignment = { vertical: "middle", wrapText: false };
    added.getCell("amountInr").numFmt = "₹#,##0.00";

    if (row.billFileName) {
      const targetHref = options.useRelativeFileLinks
        ? `bills/${row.billFileName}`
        : cleanBaseUrl
          ? `${cleanBaseUrl}/api/expenses/${row.expenseId}/file`
          : `/api/expenses/${row.expenseId}/file`;

      const fileCell = added.getCell("billFileName");
      fileCell.value = {
        text: row.billFileName,
        hyperlink: targetHref,
        tooltip: options.useRelativeFileLinks
          ? `Open bills/${row.billFileName}`
          : "Open bill file in BillSnap",
      };
      fileCell.font = {
        color: { argb: "FF09515E" },
        underline: true,
      };
    }
  }

  // Auto-width adjustment based on cell content, clamped to readable bounds
  sheet.columns.forEach((column) => {
    let maxLen = typeof column.header === "string" ? column.header.length : 10;
    column.eachCell?.({ includeEmpty: false }, (cell) => {
      const val = cell.value;
      const str =
        val && typeof val === "object" && "text" in val
          ? String(val.text)
          : val == null
            ? ""
            : String(val);
      if (str.length > maxLen) maxLen = str.length;
    });
    column.width = Math.min(48, Math.max(12, maxLen + 3));
  });

  // --- Sheet 2: Money Flow Summary & Visual Bars ---
  const flow = workbook.addWorksheet("Money Flow", {
    views: [{ showGridLines: false }],
  });
  flow.columns = [
    { width: 28 },
    { width: 18 },
    { width: 12 },
    { width: 24 },
  ];

  const totalPaise = rows.reduce(
    (sum, r) => sum + (Number.isFinite(r.amountPaise) ? r.amountPaise : 0),
    0
  );
  const totalInr = totalPaise / 100;
  const billCount = rows.length;
  const avgInr = billCount > 0 ? Math.round(totalPaise / billCount) / 100 : 0;

  flow.mergeCells("A1:D1");
  const titleCell = flow.getCell("A1");
  titleCell.value = `BillSnap — Money Flow${options.rangeLabel ? ` (${options.rangeLabel})` : ""}`;
  titleCell.font = { bold: true, size: 15, color: { argb: "FFFFFFFF" } };
  titleCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1B1B1B" },
  };
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  flow.getRow(1).height = 32;

  flow.getRow(3).values = [
    "Total Approved Spend",
    "Approved Bills",
    "Avg. Bill Size",
    "Date Range",
  ];
  flow.getRow(3).font = { bold: true, size: 10, color: { argb: "FF575856" } };
  flow.getRow(4).values = [
    totalInr,
    billCount,
    avgInr,
    options.rangeLabel || "All dates",
  ];
  flow.getRow(4).height = 24;
  flow.getCell("A4").numFmt = "₹#,##0.00";
  flow.getCell("C4").numFmt = "₹#,##0.00";
  flow.getRow(4).font = { bold: true, size: 13, color: { argb: "FF09515E" } };
  flow.getRow(4).eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFF7F7F5" },
    };
    cell.border = {
      bottom: { style: "thin", color: { argb: "FFAA8453" } },
    };
  });

  let cursorRow = 6;
  const writeSection = (
    heading: string,
    labelHeader: string,
    entries: Array<{ label: string; amount: number; count: number }>,
    barColorArgb: string
  ) => {
    flow.getCell(`A${cursorRow}`).value = heading;
    flow.getCell(`A${cursorRow}`).font = {
      bold: true,
      size: 12,
      color: { argb: "FF1B1B1B" },
    };
    cursorRow += 1;

    const hdr = flow.getRow(cursorRow);
    hdr.values = [labelHeader, "Spend (INR)", "Share", "Visual Distribution"];
    hdr.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
    hdr.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF1B1B1B" },
    };
    hdr.height = 20;
    cursorRow += 1;

    const maxAmount = entries.reduce((m, e) => Math.max(m, e.amount), 0);
    if (entries.length === 0) {
      flow.getCell(`A${cursorRow}`).value =
        "No approved expenses in this range";
      flow.getCell(`A${cursorRow}`).font = {
        italic: true,
        color: { argb: "FF575856" },
      };
      cursorRow += 2;
      return;
    }

    for (const entry of entries) {
      const share = totalInr > 0 ? entry.amount / totalInr : 0;
      const ratioToMax = maxAmount > 0 ? entry.amount / maxAmount : 0;
      const r = flow.getRow(cursorRow);
      r.values = [
        `${entry.label} (${entry.count})`,
        entry.amount,
        share,
        buildVisualBar(ratioToMax),
      ];
      r.getCell(2).numFmt = "₹#,##0.00";
      r.getCell(3).numFmt = "0.0%";
      r.getCell(4).font = {
        name: "Courier New",
        size: 10,
        color: { argb: barColorArgb },
      };
      r.eachCell((cell) => {
        cell.border = {
          bottom: { style: "hair", color: { argb: "FFEAEAEA" } },
        };
      });
      cursorRow += 1;
    }

    cursorRow += 1;
  };

  const categoryMap = new Map<string, { paise: number; count: number }>();
  const monthMap = new Map<string, { paise: number; count: number }>();
  const vendorMap = new Map<string, { paise: number; count: number }>();

  for (const row of rows) {
    const paise = Number.isFinite(row.amountPaise) ? row.amountPaise : 0;
    const cat = row.category.trim() || "Uncategorized";
    const c = categoryMap.get(cat) ?? { paise: 0, count: 0 };
    c.paise += paise;
    c.count += 1;
    categoryMap.set(cat, c);

    if (row.billDate && /^\d{4}-\d{2}/.test(row.billDate)) {
      const mKey = row.billDate.slice(0, 7);
      const m = monthMap.get(mKey) ?? { paise: 0, count: 0 };
      m.paise += paise;
      m.count += 1;
      monthMap.set(mKey, m);
    }

    const vendor = row.vendorName.trim() || "Unspecified / Cash";
    const v = vendorMap.get(vendor) ?? { paise: 0, count: 0 };
    v.paise += paise;
    v.count += 1;
    vendorMap.set(vendor, v);
  }

  writeSection(
    "Spend by Category",
    "Category",
    Array.from(categoryMap.entries())
      .map(([label, d]) => ({ label, amount: d.paise / 100, count: d.count }))
      .sort((a, b) => b.amount - a.amount),
    "FF09515E"
  );

  writeSection(
    "Monthly Spend Trend",
    "Month",
    Array.from(monthMap.entries())
      .map(([label, d]) => ({ label, amount: d.paise / 100, count: d.count }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    "FF148587"
  );

  writeSection(
    "Top Vendors",
    "Vendor",
    Array.from(vendorMap.entries())
      .map(([label, d]) => ({ label, amount: d.paise / 100, count: d.count }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 10),
    "FFAA8453"
  );

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export interface ZipBillFile {
  name: string;
  buffer: Buffer;
}

export interface GenerateZipInput {
  dataFileName: string;
  dataBuffer: Buffer;
  billFiles: ZipBillFile[];
  missingFiles?: string[];
}

export async function generateZipBuffer({
  dataFileName,
  dataBuffer,
  billFiles,
  missingFiles = [],
}: GenerateZipInput): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const archive = new ZipArchive({ zlib: { level: 6 } });
    const chunks: Buffer[] = [];

    archive.on("data", (chunk: Buffer) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    archive.on("end", () => {
      resolve(Buffer.concat(chunks));
    });
    archive.on("error", (err: Error) => {
      reject(err);
    });

    archive.append(dataBuffer, { name: dataFileName });

    for (const file of billFiles) {
      const safeName = file.name.split(/[/\\]/).pop() || "bill";
      archive.append(file.buffer, { name: `bills/${safeName}` });
    }

    if (missingFiles.length > 0) {
      const manifest = [
        "The following bill files could not be retrieved from storage during export:",
        "",
        ...missingFiles.map((name) => `- ${name}`),
        "",
      ].join("\n");
      archive.append(Buffer.from(manifest, "utf8"), {
        name: "MISSING_FILES.txt",
      });
    }

    void archive.finalize();
  });
}
