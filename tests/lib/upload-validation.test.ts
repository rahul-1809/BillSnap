import { describe, expect, it } from "vitest";
import {
  ALLOWED_MIME_TYPES,
  MAX_FILE_SIZE_BYTES,
  matchesFileSignature,
  sanitizeDownloadFileName,
  validateBillFile,
} from "@/lib/upload-validation";
import {
  BILL_FILE_KEY_REGEX,
  approveSchema,
  directorSubmitSchema,
  isValidCalendarDate,
  reasonSchema,
  staffSubmitSchema,
} from "@/lib/expense-schemas";

const VALID_USER_UUID = "11111111-1111-4111-8111-111111111111";
const VALID_FILE_UUID = "22222222-2222-4222-8222-222222222222";
const VALID_FILE_KEY = `bills/${VALID_USER_UUID}/2026/12/${VALID_FILE_UUID}.jpg`;
const VALID_PDF_KEY = `bills/${VALID_USER_UUID}/2026/12/${VALID_FILE_UUID}.pdf`;

describe("validateBillFile", () => {
  it("exports allowed MIME types and 15 MB max size", () => {
    expect(ALLOWED_MIME_TYPES).toEqual([
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/heic",
      "image/heif",
      "application/pdf",
    ]);
    expect(MAX_FILE_SIZE_BYTES).toBe(15 * 1024 * 1024);
  });

  it.each([
    { name: "receipt.jpg", mimeType: "image/jpeg", sizeBytes: 1024 },
    { name: "receipt.JPEG", mimeType: "image/jpeg", sizeBytes: 2048 },
    { name: "invoice.png", mimeType: "image/png", sizeBytes: 5000 },
    { name: "snap.webp", mimeType: "image/webp", sizeBytes: 4096 },
    { name: "iphone.heic", mimeType: "image/heic", sizeBytes: 10240 },
    { name: "iphone.heif", mimeType: "image/heif", sizeBytes: 10240 },
    { name: "bill.pdf", mimeType: "application/pdf", sizeBytes: 50000 },
  ])("accepts valid file $name ($mimeType)", (meta) => {
    expect(validateBillFile(meta)).toEqual({ ok: true });
  });

  it("rejects .doc and .docx files", () => {
    const docResult = validateBillFile({
      name: "bill.doc",
      mimeType: "application/msword",
      sizeBytes: 1024,
    });
    expect(docResult.ok).toBe(false);

    const docxResult = validateBillFile({
      name: "bill.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      sizeBytes: 1024,
    });
    expect(docxResult.ok).toBe(false);
  });

  it("rejects spoofed MIME types and mismatched extensions", () => {
    const spoofed = validateBillFile({
      name: "bill.jpg",
      mimeType: "application/octet-stream",
      sizeBytes: 1024,
    });
    expect(spoofed.ok).toBe(false);

    const mismatched = validateBillFile({
      name: "bill.pdf",
      mimeType: "image/jpeg",
      sizeBytes: 1024,
    });
    expect(mismatched.ok).toBe(false);

    const noExt = validateBillFile({
      name: "bill",
      mimeType: "image/jpeg",
      sizeBytes: 1024,
    });
    expect(noExt.ok).toBe(false);
  });

  it("rejects empty files and files over 15 MB", () => {
    expect(
      validateBillFile({
        name: "empty.jpg",
        mimeType: "image/jpeg",
        sizeBytes: 0,
      }).ok
    ).toBe(false);

    expect(
      validateBillFile({
        name: "huge.pdf",
        mimeType: "application/pdf",
        sizeBytes: 16 * 1024 * 1024,
      }).ok
    ).toBe(false);

    expect(
      validateBillFile({
        name: "exact-limit.pdf",
        mimeType: "application/pdf",
        sizeBytes: MAX_FILE_SIZE_BYTES,
      })
    ).toEqual({ ok: true });
  });

  it("verifies magic-byte file signatures against declared MIME types", () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const webp = Buffer.from("RIFF1234WEBPVP8 ");
    const pdf = Buffer.from("%PDF-1.7\n1 0 obj");
    const heic = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]);
    const fakeHtml = Buffer.from("<html><script>alert(1)</script></html>");

    expect(matchesFileSignature(jpeg, "image/jpeg")).toBe(true);
    expect(matchesFileSignature(png, "image/png")).toBe(true);
    expect(matchesFileSignature(webp, "image/webp")).toBe(true);
    expect(matchesFileSignature(pdf, "application/pdf")).toBe(true);
    expect(matchesFileSignature(heic, "image/heic")).toBe(true);
    expect(matchesFileSignature(fakeHtml, "image/jpeg")).toBe(false);
    expect(matchesFileSignature(fakeHtml, "application/pdf")).toBe(false);
    expect(matchesFileSignature(png, "image/jpeg")).toBe(false);
    expect(matchesFileSignature(Buffer.from([0xff, 0xd8]), "image/jpeg")).toBe(false);
  });

  it("sanitizes Content-Disposition filenames", () => {
    expect(sanitizeDownloadFileName('../../etc/passwd')).toBe("passwd");
    expect(sanitizeDownloadFileName('bill"\r\nX-Injected: 1.pdf')).toBe(
      "billX-Injected: 1.pdf"
    );
    expect(sanitizeDownloadFileName("")).toBe("bill");
  });
});

describe("expense-schemas", () => {
  describe("calendar date validation", () => {
    it("accepts valid calendar dates including leap day 2024-02-29", () => {
      expect(isValidCalendarDate("2026-12-30")).toBe(true);
      expect(isValidCalendarDate("2024-02-29")).toBe(true);
    });

    it("rejects impossible calendar dates", () => {
      expect(isValidCalendarDate("2026-02-31")).toBe(false);
      expect(isValidCalendarDate("2026-13-01")).toBe(false);
      expect(isValidCalendarDate("2026-02-29")).toBe(false);
      expect(isValidCalendarDate("not-a-date")).toBe(false);
    });

    it("rejects impossible billDate in approveSchema and staffSubmitSchema", () => {
      expect(
        approveSchema.safeParse({
          billDate: "2026-02-31",
          amountPaise: 50000,
          category: "Travel",
        }).success
      ).toBe(false);

      expect(
        approveSchema.safeParse({
          billDate: "2024-02-29",
          amountPaise: 50000,
          category: "Travel",
        }).success
      ).toBe(true);

      expect(
        staffSubmitSchema.safeParse({
          hasBill: false,
          billDate: "2026-13-01",
          amountPaise: 10000,
          category: "Transport",
          notes: "Cash auto",
          noBillReason: "No receipt",
        }).success
      ).toBe(false);
    });
  });

  describe("fileKey validation", () => {
    it("matches user-scoped R2 key format and rejects traversal/arbitrary keys", () => {
      expect(BILL_FILE_KEY_REGEX.test(VALID_FILE_KEY)).toBe(true);
      expect(BILL_FILE_KEY_REGEX.test(VALID_PDF_KEY)).toBe(true);
      expect(BILL_FILE_KEY_REGEX.test("bills/2026/12/abc.jpg")).toBe(false);
      expect(BILL_FILE_KEY_REGEX.test("bills/../secret.pdf")).toBe(false);
      expect(
        BILL_FILE_KEY_REGEX.test(
          `bills/${VALID_USER_UUID}/2026/13/${VALID_FILE_UUID}.jpg`
        )
      ).toBe(false);
      expect(
        BILL_FILE_KEY_REGEX.test(
          `bills/${VALID_USER_UUID}/2026/12/${VALID_FILE_UUID}.exe`
        )
      ).toBe(false);
    });

    it("requires all 4 file metadata fields when hasBill is true", () => {
      expect(
        directorSubmitSchema.safeParse({
          hasBill: true,
          category: "Food",
          notes: "Client lunch",
          fileKey: VALID_FILE_KEY,
        }).success
      ).toBe(false);

      expect(
        staffSubmitSchema.safeParse({
          hasBill: true,
          billDate: "2026-12-30",
          amountPaise: 125050,
          category: "Food",
          notes: "Team dinner",
          fileKey: VALID_PDF_KEY,
          fileName: "receipt.pdf",
          fileMimeType: "application/pdf",
        }).success
      ).toBe(false);
    });
  });

  describe("directorSubmitSchema", () => {
    it("accepts a Director bill upload with only category and notes", () => {
      const parsed = directorSubmitSchema.safeParse({
        hasBill: true,
        category: "Food",
        notes: "Client lunch",
        fileKey: VALID_FILE_KEY,
        fileName: "lunch.jpg",
        fileMimeType: "image/jpeg",
        fileSizeBytes: 12345,
      });
      expect(parsed.success).toBe(true);
    });

    it("accepts a Director no-bill submission with positive amount and notes", () => {
      const parsed = directorSubmitSchema.safeParse({
        hasBill: false,
        amountPaise: 45000,
        category: "Transport",
        notes: "Auto fare from airport",
      });
      expect(parsed.success).toBe(true);
    });

    it("rejects Director no-bill submission with empty or whitespace notes", () => {
      expect(
        directorSubmitSchema.safeParse({
          hasBill: false,
          amountPaise: 45000,
          category: "Transport",
          notes: "   ",
        }).success
      ).toBe(false);
    });

    it("rejects Director no-bill submission with zero or negative amount", () => {
      expect(
        directorSubmitSchema.safeParse({
          hasBill: false,
          amountPaise: 0,
          category: "Transport",
          notes: "Auto fare",
        }).success
      ).toBe(false);

      expect(
        directorSubmitSchema.safeParse({
          hasBill: false,
          amountPaise: -100,
          category: "Transport",
          notes: "Auto fare",
        }).success
      ).toBe(false);
    });
  });

  describe("staffSubmitSchema", () => {
    it("accepts valid staff bill submission", () => {
      const parsed = staffSubmitSchema.safeParse({
        hasBill: true,
        billDate: "2026-12-30",
        vendorName: "Swiggy",
        amountPaise: 125050,
        category: "Food",
        notes: "Team dinner",
        fileKey: VALID_PDF_KEY,
        fileName: "receipt.pdf",
        fileMimeType: "application/pdf",
        fileSizeBytes: 5000,
      });
      expect(parsed.success).toBe(true);
    });

    it("requires noBillReason when hasBill is false", () => {
      expect(
        staffSubmitSchema.safeParse({
          hasBill: false,
          billDate: "2026-12-30",
          amountPaise: 10000,
          category: "Transport",
          notes: "Cash auto",
          noBillReason: "   ",
        }).success
      ).toBe(false);

      expect(
        staffSubmitSchema.safeParse({
          hasBill: false,
          billDate: "2026-12-30",
          amountPaise: 10000,
          category: "Transport",
          notes: "Cash auto",
          noBillReason: "Metered auto does not provide printed receipt",
        }).success
      ).toBe(true);
    });
  });

  describe("approveSchema", () => {
    it("allows optional vendorName and requires positive amountPaise", () => {
      expect(
        approveSchema.safeParse({
          billDate: "2026-12-30",
          amountPaise: 50000,
          category: "Travel",
        }).success
      ).toBe(true);

      expect(
        approveSchema.safeParse({
          billDate: "2026-12-30",
          amountPaise: 0,
          category: "Travel",
        }).success
      ).toBe(false);

      expect(
        approveSchema.safeParse({
          billDate: "2026-12-30",
          amountPaise: -100,
          category: "Travel",
        }).success
      ).toBe(false);
    });
  });

  describe("reasonSchema", () => {
    it("trims and rejects empty reasons", () => {
      expect(reasonSchema.safeParse({ reason: "   " }).success).toBe(false);
      expect(reasonSchema.safeParse({ reason: "Blurry photo" }).success).toBe(
        true
      );
    });
  });
});
