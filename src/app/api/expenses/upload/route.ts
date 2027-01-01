import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth-helpers";
import { handleApiError } from "@/lib/api-error";
import {
  MAX_FILE_SIZE_BYTES,
  getSafeExtension,
  isAllowedMimeType,
  matchesFileSignature,
  validateBillFile,
} from "@/lib/upload-validation";
import { uploadBillObject } from "@/lib/r2";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const MAX_MULTIPART_OVERHEAD_BYTES = 2 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    const user = await requireRole(["DIRECTOR", "MANAGER", "ASSISTANT"]);

    const limit = await checkRateLimit(`upload:user:${user.id}`, 30, 60 * 60);
    if (!limit.allowed) {
      return rateLimitResponse(
        limit.retryAfterSeconds,
        "Upload limit reached. Please wait before uploading more bills."
      );
    }

    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader) {
      const contentLength = Number.parseInt(contentLengthHeader, 10);
      if (
        Number.isFinite(contentLength) &&
        contentLength > MAX_FILE_SIZE_BYTES + MAX_MULTIPART_OVERHEAD_BYTES
      ) {
        return NextResponse.json(
          {
            error:
              "File exceeds the 15 MB limit. Please upload a smaller image or PDF.",
          },
          { status: 413 }
        );
      }
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "Expected multipart form data with a file field." },
        { status: 400 }
      );
    }

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please attach a bill image or PDF file." },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        {
          error:
            "File exceeds the 15 MB limit. Please upload a smaller image or PDF.",
        },
        { status: 413 }
      );
    }

    const mimeType = file.type.trim().toLowerCase();
    const validation = validateBillFile({
      name: file.name,
      mimeType,
      sizeBytes: file.size,
    });

    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    if (!isAllowedMimeType(mimeType)) {
      return NextResponse.json(
        { error: "Unsupported file type." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (buffer.length <= 0) {
      return NextResponse.json(
        { error: "The selected file is empty." },
        { status: 400 }
      );
    }
    if (buffer.length > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        {
          error:
            "File exceeds the 15 MB limit. Please upload a smaller image or PDF.",
        },
        { status: 413 }
      );
    }

    if (!matchesFileSignature(buffer, mimeType)) {
      return NextResponse.json(
        {
          error:
            "File contents do not match the declared image or PDF format.",
        },
        { status: 400 }
      );
    }

    const now = new Date();
    const year = String(now.getUTCFullYear());
    const month = String(now.getUTCMonth() + 1).padStart(2, "0");
    const safeExt = getSafeExtension(file.name, mimeType);
    const fileKey = `bills/${user.id}/${year}/${month}/${crypto.randomUUID()}.${safeExt}`;

    await uploadBillObject(fileKey, buffer, mimeType);

    return NextResponse.json(
      {
        fileKey,
        fileName: file.name.slice(0, 255),
        fileMimeType: mimeType,
        fileSizeBytes: buffer.length,
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleApiError(
      err,
      "expenses/upload POST",
      "Could not upload bill file. Please try again."
    );
  }
}
