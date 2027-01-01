import { z } from "zod";

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

const httpUrlSchema = z
  .string()
  .trim()
  .min(1)
  .refine(isHttpUrl, "Must be a valid http(s) URL");

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().trim().min(1, "DATABASE_URL is required"),
  AUTH_SECRET: z
    .string()
    .trim()
    .min(32, "AUTH_SECRET must be at least 32 characters"),
  AUTH_URL: httpUrlSchema,
  R2_ACCOUNT_ID: z.string().trim().min(1, "R2_ACCOUNT_ID is required"),
  R2_ACCESS_KEY_ID: z.string().trim().min(1, "R2_ACCESS_KEY_ID is required"),
  R2_SECRET_ACCESS_KEY: z
    .string()
    .trim()
    .min(1, "R2_SECRET_ACCESS_KEY is required"),
  R2_BUCKET_NAME: z.string().trim().min(1, "R2_BUCKET_NAME is required"),
  GEMINI_API_KEY: z.string().trim().optional(),
  GOOGLE_CLIENT_ID: z.string().trim().optional(),
  GOOGLE_CLIENT_SECRET: z.string().trim().optional(),
});

export function validateServerEnv(): void {
  const result = serverEnvSchema.safeParse(process.env);
  if (result.success) {
    return;
  }

  const issues = result.error.issues
    .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("; ");

  const message = `Invalid server environment configuration: ${issues}`;
  if (process.env.NODE_ENV === "production") {
    throw new Error(message);
  }
  console.warn(`[env] ${message}`);
}

/**
 * Returns the configured canonical application origin (AUTH_URL).
 * Never falls back to request headers (`Host` / `request.url`) to prevent Host header poisoning.
 */
export function getRequiredAppOrigin(): string {
  const raw = process.env.AUTH_URL?.trim();
  if (!raw || !isHttpUrl(raw)) {
    throw new Error("AUTH_URL must be configured as a valid http(s) URL");
  }
  return new URL(raw).origin;
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}
