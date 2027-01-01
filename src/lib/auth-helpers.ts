import crypto from "node:crypto";
import type { UserRole } from "@/db/schema";

export const BCRYPT_COST = 12;
export const INVITE_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const RESET_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export class AuthError extends Error {
  status: 401 | 403;

  constructor(status: 401 | 403, message: string) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

export function hashSetupToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

/**
 * Generates a one-time setup/reset token for invite-only password setup.
 * Raw token is shown once to the Manager; only SHA-256 hash is stored in DB.
 */
export function generateSetupToken(ttlMs = INVITE_TOKEN_TTL_MS): {
  raw: string;
  hash: string;
  expiresAt: Date;
} {
  const raw = crypto.randomBytes(32).toString("base64url");
  const hash = hashSetupToken(raw);
  const expiresAt = new Date(Date.now() + ttlMs);
  return { raw, hash, expiresAt };
}

/**
 * Constant-time verification of a one-time setup token against its stored hash and expiry.
 */
export function verifySetupToken(
  raw: string,
  hash: string,
  expiresAt: Date
): boolean {
  if (!raw || !hash || !expiresAt || Number.isNaN(expiresAt.getTime())) {
    return false;
  }

  if (expiresAt.getTime() <= Date.now()) {
    return false;
  }

  const computedHash = hashSetupToken(raw);
  if (!/^[a-f0-9]{64}$/i.test(hash) || computedHash.length !== hash.length) {
    return false;
  }

  try {
    return crypto.timingSafeEqual(
      Buffer.from(computedHash, "hex"),
      Buffer.from(hash, "hex")
    );
  } catch {
    return false;
  }
}

/**
 * Enforces the single active Financial Manager rule on invite/reactivation.
 */
export function canInviteRole(
  role: UserRole,
  hasActiveManager: boolean
): boolean {
  if (role === "MANAGER" && hasActiveManager) {
    return false;
  }
  return true;
}

/**
 * Ensures the current request has an authenticated session matching one of the allowed roles.
 * Throws AuthError(401) if unauthenticated or AuthError(403) if role is not permitted.
 */
export async function requireRole(roles: UserRole[]): Promise<SessionUser> {
  const { auth } = await import("@/lib/auth");
  const { db } = await import("@/db");
  const { users } = await import("@/db/schema");
  const { eq } = await import("drizzle-orm");

  const session = await auth();

  if (!session?.user?.id || !session.user.role) {
    throw new AuthError(401, "Authentication required");
  }

  const [dbUser] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      isActive: users.isActive,
      sessionVersion: users.sessionVersion,
    })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  if (!dbUser || !dbUser.isActive) {
    throw new AuthError(401, "Your account is no longer active");
  }

  if (
    typeof session.user.sessionVersion !== "number" ||
    dbUser.sessionVersion !== session.user.sessionVersion
  ) {
    throw new AuthError(401, "Your session has expired. Please sign in again.");
  }

  if (!roles.includes(dbUser.role)) {
    throw new AuthError(403, "You do not have permission to perform this action");
  }

  return {
    id: dbUser.id,
    name: dbUser.name,
    email: dbUser.email,
    role: dbUser.role,
  };
}
