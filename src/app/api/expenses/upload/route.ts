import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { AuthError, requireRole } from "@/lib/auth-helpers";
import {
  getSafeExtension,
  isAllowedMimeType,
  validateBillFile,
} from "@/lib/upload-validation";
import { uploadBillObject } from "@/lib/r2";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let user;
  try {
    user = await requireRole(["DIRECTOR", "MANAGER", "ASSISTANT"]);
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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

  const now = new Date();
  const year = String(now.getUTCFullYear());
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const safeExt = getSafeExtension(file.name, mimeType);
  const fileKey = `bills/${user.id}/${year}/${month}/${crypto.randomUUID()}.${safeExt}`;

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  try {
    await uploadBillObject(fileKey, buffer, mimeType);
  } catch (err) {
    console.error("Failed to upload bill to R2:", err);
    return NextResponse.json(
      { error: "Could not upload bill file. Please try again." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      fileKey,
      fileName: file.name.slice(0, 255),
      fileMimeType: mimeType,
      fileSizeBytes: file.size,
    },
    { status: 201 }
  );
}
