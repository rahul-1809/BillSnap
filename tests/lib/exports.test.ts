import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import {
  buildExportRows,
  generateCsv,
  generateHtmlReport,
  generateXlsxBuffer,
  generateZipBuffer,
  neutralizeCsvFormula,
  type ExportSourceExpense,
} from "@/lib/exports";

describe("exports helpers", () => {
  const sampleExpenses: ExportSourceExpense[] = [
    {
      id: "11111111-1111-4111-8111-111111111111",
      billDate: "2026-12-05",
      vendorName: 'Grand "Spice", Goa',
      category: "Food",
      amountPaise: 124550,
      notes: "Team dinner\nClient visit",
      status: "APPROVED",
      submittedBy: "Director User",
      reviewedBy: "Manager User",
      reviewedAt: new Date("2026-12-06T10:30:00Z"),
      hasBill: true,
      fileName: "dinner receipt.jpg",
      fileKey: "bills/u/2026/12/a.jpg",
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      billDate: "2026-12-08",
      vendorName: "=HYPERLINK(\"http://evil.example\")",
      category: "Travel",
      amountPaise: 50000,
      notes: "+SUM(A1:A2)",
      status: "APPROVED",
      submittedBy: "Assistant User",
      reviewedBy: "Manager User",
      reviewedAt: "2026-12-09T08:00:00.000Z",
      hasBill: true,
      fileName: "dinner receipt.jpg", // duplicate original name
      fileKey: "bills/u/2026/12/b.jpg",
    },
    {
      id: "33333333-3333-4333-8333-333333333333",
      billDate: "2026-12-10",
      vendorName: null,
      category: "Transport",
      amountPaise: 25000,
      notes: "Cash auto fare - no bill",
      status: "APPROVED",
      submittedBy: "Director User",
      reviewedBy: "Manager User",
      reviewedAt: null,
      hasBill: false,
      fileName: null,
      fileKey: null,
    },
  ];

  it("maps rows and creates safe unique billFileName values only when hasBill is true", () => {
    const rows = buildExportRows(sampleExpenses);

    expect(rows).toHaveLength(3);
    expect(rows[0].amountInr).toBe(1245.5);
    expect(rows[0].amountFormatted).toBe("₹1,245.50");
    expect(rows[0].billFileName).toMatch(/\.jpg$/);
    expect(rows[0].billFileName).not.toContain(" ");
    expect(rows[0].billFileName).not.toContain("/");

    // Duplicate original names must produce distinct safe filenames
    expect(rows[1].billFileName).toMatch(/\.jpg$/);
    expect(rows[1].billFileName).not.toBe(rows[0].billFileName);

    // No-bill row leaves billFileName empty
    expect(rows[2].billFileName).toBe("");
    expect(rows[2].vendorName).toBe("");
  });

  it("escapes CSV commas, quotes, newlines and neutralizes formula injection on text cells", () => {
    const rows = buildExportRows(sampleExpenses);
    const csv = generateCsv(rows);
    const lines = csv.split("\r\n");

    expect(lines[0]).toBe(
      "Bill Date,Vendor,Category,Amount (INR),Amount (Formatted),Notes,Status,Submitted By,Reviewed By,Reviewed At,Bill File"
    );

    // Escaped quotes, commas, and embedded newline
    expect(csv).toContain('"Grand ""Spice"", Goa"');
    expect(csv).toContain('"Team dinner\nClient visit"');

    // Formula neutralization (prefixed with single quote)
    expect(csv).toContain(`"'=HYPERLINK(""http://evil.example"")"`);
    expect(csv).toContain(",'+SUM(A1:A2),");

    // Numeric amount remains unquoted numeric value
    expect(csv).toContain(",1245.5,");
  });

  it("generates a valid .xlsx buffer with clickable Bill File links and Money Flow sheet", async () => {
    const rows = buildExportRows(sampleExpenses);
    const buffer = await generateXlsxBuffer(rows, {
      baseUrl: "https://billsnap-web-production.up.railway.app",
      rangeLabel: "Dec 2026",
    });

    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.length).toBeGreaterThan(0);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    const sheet = workbook.getWorksheet("Expenses");
    expect(sheet).toBeDefined();

    const headerValues = sheet!.getRow(1).values as Array<string | undefined>;
    expect(headerValues.slice(1)).toEqual([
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
    ]);

    expect(sheet!.getRow(2).getCell(1).value).toBe("2026-12-05");
    expect(sheet!.getRow(2).getCell(2).value).toBe('Grand "Spice", Goa');
    expect(sheet!.getRow(2).getCell(4).value).toBe(1245.5);
    expect(sheet!.getRow(2).getCell(11).value).toEqual({
      text: rows[0].billFileName,
      hyperlink:
        "https://billsnap-web-production.up.railway.app/api/expenses/11111111-1111-4111-8111-111111111111/file",
    });
    expect(sheet!.getRow(4).getCell(11).value).toBe("");

    // Money Flow summary/visuals sheet
    const flowSheet = workbook.getWorksheet("Money Flow");
    expect(flowSheet).toBeDefined();
    expect(flowSheet!.getCell("A1").value).toContain("Money Flow");
    expect(flowSheet!.getCell("A4").value).toBeCloseTo(1995.5, 2);
    expect(flowSheet!.getCell("B4").value).toBe(3);

    // Relative links when inside ZIP bundle
    const zipXlsx = await generateXlsxBuffer(rows, {
      useRelativeFileLinks: true,
    });
    const zipWb = new ExcelJS.Workbook();
    await zipWb.xlsx.load(zipXlsx as unknown as Parameters<typeof zipWb.xlsx.load>[0]);
    expect(zipWb.getWorksheet("Expenses")!.getRow(2).getCell(11).value).toEqual({
      text: rows[0].billFileName,
      hyperlink: `bills/${rows[0].billFileName}`,
    });
  });

  it("includes MISSING_FILES.txt in ZIP archive when missingFiles is non-empty", async () => {
    const withMissing = await generateZipBuffer({
      dataFileName: "expenses.csv",
      dataBuffer: Buffer.from("a,b\n1,2", "utf8"),
      billFiles: [{ name: "present.jpg", buffer: Buffer.from("img") }],
      missingFiles: ["lost-bill.pdf"],
    });
    expect(withMissing.includes(Buffer.from("MISSING_FILES.txt"))).toBe(true);
    expect(withMissing.includes(Buffer.from("bills/present.jpg"))).toBe(true);

    const withoutMissing = await generateZipBuffer({
      dataFileName: "expenses.csv",
      dataBuffer: Buffer.from("a,b\n1,2", "utf8"),
      billFiles: [{ name: "present.jpg", buffer: Buffer.from("img") }],
    });
    expect(withoutMissing.includes(Buffer.from("MISSING_FILES.txt"))).toBe(
      false
    );
  });

  it("generates a self-contained HTML report with clickable Bill File links and escaped HTML", () => {
    const rows = buildExportRows(sampleExpenses);
    const html = generateHtmlReport(rows, {
      baseUrl: "https://billsnap-web-production.up.railway.app",
      rangeLabel: "Dec 2026",
    });

    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("BillSnap Expense Report");
    expect(html).toContain(
      'href="https://billsnap-web-production.up.railway.app/api/expenses/11111111-1111-4111-8111-111111111111/file"'
    );
    expect(html).toContain("Open bill");
    // Escapes raw quotes/special chars
    expect(html).toContain("&quot;Spice&quot;");
    expect(html).toContain("Spend by Category");
  });

  it("neutralizes CSV formula payloads even with leading spaces or newlines", () => {
    expect(neutralizeCsvFormula("=1+1")).toBe("'=1+1");
    expect(neutralizeCsvFormula("+CMD|calc")).toBe("'+CMD|calc");
    expect(neutralizeCsvFormula("-2+3")).toBe("'-2+3");
    expect(neutralizeCsvFormula("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(neutralizeCsvFormula(" =1+1")).toBe("' =1+1");
    expect(neutralizeCsvFormula("  +1+1")).toBe("'  +1+1");
    expect(neutralizeCsvFormula("\t=1+1")).toBe("'\t=1+1");
    expect(neutralizeCsvFormula("\r=1+1")).toBe("'\r=1+1");
    expect(neutralizeCsvFormula("\n=1+1")).toBe("'\n=1+1");
    expect(neutralizeCsvFormula("Grand Spice Goa")).toBe("Grand Spice Goa");
  });

  it("sums integer paise accurately without floating-point drift in Money Flow and HTML", async () => {
    const rows = buildExportRows([
      {
        ...sampleExpenses[0],
        id: "44444444-4444-4444-8444-444444444444",
        amountPaise: 10,
      },
      {
        ...sampleExpenses[0],
        id: "55555555-5555-4555-8555-555555555555",
        amountPaise: 20,
      },
    ]);
    expect(rows[0].amountPaise).toBe(10);
    expect(rows[1].amountPaise).toBe(20);

    const xlsx = await generateXlsxBuffer(rows);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsx as unknown as Parameters<typeof wb.xlsx.load>[0]);
    expect(wb.getWorksheet("Money Flow")!.getCell("A4").value).toBe(0.3);

    const html = generateHtmlReport(rows);
    expect(html).toContain("₹0.30");
  });
});
