import archiver from "archiver";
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
  billDate: string;
  vendorName: string;
  category: string;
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
      billDate: expense.billDate ?? "",
      vendorName: expense.vendorName ?? "",
      category: expense.category,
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
 * Neutralizes spreadsheet formula injection on text cells starting with =, +, -, @, tab, or CR.
 */
export function neutralizeCsvFormula(value: string): string {
  if (/^[=+\-@\t\r]/.test(value)) {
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

export async function generateXlsxBuffer(rows: ExportRow[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "BillSnap — Granford Hospitality";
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
    { header: EXPORT_HEADERS[10], key: "billFileName", width: 30 },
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
    added.getCell("amountInr").numFmt = '₹#,##0.00';
  }

  // Auto-width adjustment based on cell content, clamped to readable bounds
  sheet.columns.forEach((column) => {
    let maxLen = typeof column.header === "string" ? column.header.length : 10;
    column.eachCell?.({ includeEmpty: false }, (cell) => {
      const len = cell.value == null ? 0 : String(cell.value).length;
      if (len > maxLen) maxLen = len;
    });
    column.width = Math.min(45, Math.max(12, maxLen + 3));
  });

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
    const archive = archiver("zip", { zlib: { level: 6 } });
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
