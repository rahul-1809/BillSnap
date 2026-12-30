import { z } from "zod";
import { ALLOWED_MIME_TYPES, MAX_FILE_SIZE_BYTES } from "@/lib/upload-validation";

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Matches server-generated user-scoped R2 object keys:
 * bills/<userId-uuid>/<yyyy>/<mm>/<file-uuid>.<ext>
 */
export const BILL_FILE_KEY_REGEX =
  /^bills\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/\d{4}\/(0[1-9]|1[0-2])\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|heic|heif|pdf)$/i;

export function isValidCalendarDate(val: string): boolean {
  if (!isoDateRegex.test(val)) return false;
  const date = new Date(`${val}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return false;
  return date.toISOString().slice(0, 10) === val;
}

const optionalIsoDateSchema = z
  .string()
  .trim()
  .refine(isValidCalendarDate, "Enter a valid calendar date (YYYY-MM-DD)")
  .optional()
  .nullable();

const requiredIsoDateSchema = z
  .string()
  .trim()
  .refine(isValidCalendarDate, "Please choose a valid bill date");

const positivePaiseSchema = z
  .number({ invalid_type_error: "Amount must be a valid number" })
  .int("Amount must be a whole number of paise")
  .positive("Amount must be greater than ₹0.00")
  .max(Number.MAX_SAFE_INTEGER, "Amount is too large");

const categorySchema = z
  .string()
  .trim()
  .min(1, "Please select or enter a category")
  .max(80, "Category name is too long");

const optionalVendorSchema = z
  .string()
  .trim()
  .max(160, "Vendor name is too long")
  .optional()
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null));

const notesSchema = z
  .string()
  .trim()
  .max(1000, "Notes must be under 1,000 characters")
  .optional()
  .default("");

const requiredFileFieldsShape = {
  fileKey: z
    .string()
    .trim()
    .regex(BILL_FILE_KEY_REGEX, "Invalid uploaded bill file reference."),
  fileName: z
    .string()
    .trim()
    .min(1, "Uploaded file name is required.")
    .max(255, "File name is too long."),
  fileMimeType: z.enum(ALLOWED_MIME_TYPES),
  fileSizeBytes: z
    .number({ invalid_type_error: "Uploaded file size is required." })
    .int()
    .positive("Uploaded file cannot be empty.")
    .max(MAX_FILE_SIZE_BYTES, "File exceeds the 15 MB limit."),
};

const aiFieldsShape = {
  aiStatus: z.enum(["SUCCESS", "FAILED", "SKIPPED"]).optional(),
  aiBillDate: optionalIsoDateSchema,
  aiVendorName: optionalVendorSchema,
  aiAmountPaise: z.number().int().positive().optional().nullable(),
  aiSuggestedCategories: z.array(z.string().trim().min(1).max(80)).max(10).optional(),
  aiError: z.string().trim().max(500).optional().nullable(),
};

const directorWithBillSchema = z.object({
  hasBill: z.literal(true),
  category: categorySchema,
  notes: notesSchema,
  ...requiredFileFieldsShape,
  ...aiFieldsShape,
});

const directorNoBillSchema = z.object({
  hasBill: z.literal(false),
  amountPaise: positivePaiseSchema,
  category: categorySchema,
  notes: notesSchema,
});

export const directorSubmitSchema = z.discriminatedUnion("hasBill", [
  directorWithBillSchema,
  directorNoBillSchema,
]);

export type DirectorSubmitInput = z.infer<typeof directorSubmitSchema>;

const staffWithBillSchema = z.object({
  hasBill: z.literal(true),
  billDate: requiredIsoDateSchema,
  vendorName: optionalVendorSchema,
  amountPaise: positivePaiseSchema,
  category: categorySchema,
  notes: notesSchema,
  ...requiredFileFieldsShape,
  ...aiFieldsShape,
});

const staffNoBillSchema = z.object({
  hasBill: z.literal(false),
  billDate: requiredIsoDateSchema,
  vendorName: optionalVendorSchema,
  amountPaise: positivePaiseSchema,
  category: categorySchema,
  notes: notesSchema,
  noBillReason: z
    .string()
    .trim()
    .min(1, "Please explain why there is no bill")
    .max(500, "No-bill reason must be under 500 characters"),
});

export const staffSubmitSchema = z.discriminatedUnion("hasBill", [
  staffWithBillSchema,
  staffNoBillSchema,
]);

export type StaffSubmitInput = z.infer<typeof staffSubmitSchema>;

export const approveSchema = z.object({
  billDate: requiredIsoDateSchema,
  vendorName: optionalVendorSchema,
  amountPaise: positivePaiseSchema,
  category: categorySchema,
  notes: notesSchema.optional(),
});

export type ApproveInput = z.infer<typeof approveSchema>;

export const reasonSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, "A reason is required")
    .max(500, "Reason must be under 500 characters"),
});

export type ReasonInput = z.infer<typeof reasonSchema>;

export function normalizeCategoryKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}
