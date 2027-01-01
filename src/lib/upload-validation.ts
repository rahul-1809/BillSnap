export const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "application/pdf",
] as const;

export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];

export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

const MIME_TO_EXTENSIONS: Record<AllowedMimeType, readonly string[]> = {
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "image/heic": ["heic"],
  "image/heif": ["heif", "heic"],
  "application/pdf": ["pdf"],
};

const BLOCKED_EXTENSIONS = new Set(["doc", "docx", "xls", "xlsx", "ppt", "pptx"]);

export interface BillFileMeta {
  name: string;
  mimeType: string;
  sizeBytes: number;
}

export type BillFileValidationResult =
  | { ok: true }
  | { ok: false; error: string };

export function extractFileExtension(fileName: string): string {
  const trimmed = fileName.trim();
  const lastDot = trimmed.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === trimmed.length - 1) {
    return "";
  }
  return trimmed.slice(lastDot + 1).toLowerCase();
}

export function isAllowedMimeType(mimeType: string): mimeType is AllowedMimeType {
  return (ALLOWED_MIME_TYPES as readonly string[]).includes(
    mimeType.trim().toLowerCase()
  );
}

/**
 * Maps an already-validated MIME type + filename to a safe canonical extension for R2 keys.
 */
export function getSafeExtension(fileName: string, mimeType: AllowedMimeType): string {
  const ext = extractFileExtension(fileName);
  const validExts = MIME_TO_EXTENSIONS[mimeType];
  if (validExts.includes(ext)) {
    return ext === "jpeg" ? "jpg" : ext;
  }
  return validExts[0];
}

export function validateBillFile(meta: BillFileMeta): BillFileValidationResult {
  const name = meta.name?.trim() ?? "";
  const mimeType = meta.mimeType?.trim().toLowerCase() ?? "";
  const sizeBytes = meta.sizeBytes;

  if (!name) {
    return { ok: false, error: "File name is required." };
  }

  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { ok: false, error: "The selected file is empty." };
  }

  if (sizeBytes > MAX_FILE_SIZE_BYTES) {
    return {
      ok: false,
      error: "File exceeds the 15 MB limit. Please upload a smaller image or PDF.",
    };
  }

  const ext = extractFileExtension(name);
  if (BLOCKED_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: "Word/Office documents are not supported. Upload a JPG, PNG, WebP, HEIC, or PDF.",
    };
  }

  if (!ext) {
    return {
      ok: false,
      error: "File must have a valid extension (.jpg, .png, .webp, .heic, or .pdf).",
    };
  }

  if (!isAllowedMimeType(mimeType)) {
    return {
      ok: false,
      error: "Unsupported file type. Upload a JPG, PNG, WebP, HEIC, or PDF.",
    };
  }

  const allowedExts = MIME_TO_EXTENSIONS[mimeType];
  if (!allowedExts.includes(ext)) {
    return {
      ok: false,
      error: "File extension does not match its content type.",
    };
  }

  return { ok: true };
}

const HEIC_BRANDS = new Set([
  "heic",
  "heix",
  "hevc",
  "hevx",
  "heim",
  "heis",
  "hevm",
  "hevs",
  "mif1",
  "msf1",
]);

/**
 * Verifies actual file magic bytes against the declared MIME type to prevent
 * renamed executables, HTML, or SVG payloads disguised as bill images/PDFs.
 */
export function matchesFileSignature(
  buffer: Buffer,
  mimeType: AllowedMimeType
): boolean {
  if (!buffer || buffer.length < 12) {
    return false;
  }

  switch (mimeType) {
    case "image/jpeg":
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case "image/png":
      return buffer
        .subarray(0, 8)
        .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case "image/webp":
      return (
        buffer.toString("ascii", 0, 4) === "RIFF" &&
        buffer.toString("ascii", 8, 12) === "WEBP"
      );
    case "application/pdf":
      return buffer.toString("ascii", 0, 5) === "%PDF-";
    case "image/heic":
    case "image/heif": {
      const boxType = buffer.toString("ascii", 4, 8);
      const majorBrand = buffer.toString("ascii", 8, 12).toLowerCase();
      return boxType === "ftyp" && HEIC_BRANDS.has(majorBrand);
    }
  }
}

/**
 * Sanitizes a user-provided filename for safe use inside Content-Disposition headers.
 */
export function sanitizeDownloadFileName(fileName: string): string {
  const base = fileName.split(/[/\\]/).pop() ?? "bill";
  const cleaned = base
    .replace(/[\r\n"';\\]+/g, "")
    .replace(/[^\x20-\x7E]+/g, "-")
    .trim()
    .slice(0, 120);
  return cleaned || "bill";
}
