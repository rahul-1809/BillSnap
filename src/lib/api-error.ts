import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth-helpers";

export function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { code?: unknown; cause?: { code?: unknown } };
  return record.code === "23505" || record.cause?.code === "23505";
}

export function handleApiError(
  err: unknown,
  context: string,
  fallbackMessage = "Something went wrong. Please try again."
): NextResponse {
  if (err instanceof AuthError) {
    return NextResponse.json(
      { error: err.message },
      { status: err.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  console.error(`[${context}]`, err);
  return NextResponse.json(
    { error: fallbackMessage },
    { status: 500, headers: { "Cache-Control": "no-store" } }
  );
}
