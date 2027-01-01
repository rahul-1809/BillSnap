import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { authConfig } from "@/lib/auth.config";
import { isGoogleOAuthConfigured } from "@/lib/env";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
});

// Bounded 5s cache inside jwt callback so rapid page waterfalls don't hit Postgres repeatedly,
// while keeping any multi-replica revocation window very short.
// Sensitive mutations verify live in requireRole(), and mutations call invalidateJwtUserCache(userId).
const JWT_USER_CACHE_TTL_MS = 5_000;
const JWT_USER_CACHE_MAX = 500;
const jwtUserCache = new Map<
  string,
  {
    expiresAt: number;
    data: {
      name: string;
      email: string;
      role: "DIRECTOR" | "MANAGER" | "ASSISTANT";
      avatar: string | null;
      isActive: boolean;
      sessionVersion: number;
    } | null;
  }
>();

export function invalidateJwtUserCache(userId: string): void {
  jwtUserCache.delete(userId);
}

function setJwtUserCache(
  userId: string,
  data: {
    name: string;
    email: string;
    role: "DIRECTOR" | "MANAGER" | "ASSISTANT";
    avatar: string | null;
    isActive: boolean;
    sessionVersion: number;
  } | null
): void {
  const now = Date.now();
  if (jwtUserCache.size >= JWT_USER_CACHE_MAX) {
    for (const [key, entry] of jwtUserCache.entries()) {
      if (entry.expiresAt <= now) {
        jwtUserCache.delete(key);
      }
    }
    if (jwtUserCache.size >= JWT_USER_CACHE_MAX) {
      const oldestKey = jwtUserCache.keys().next().value;
      if (oldestKey) jwtUserCache.delete(oldestKey);
    }
  }
  jwtUserCache.set(userId, {
    expiresAt: now + JWT_USER_CACHE_TTL_MS,
    data,
  });
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    ...(isGoogleOAuthConfigured()
      ? [
          Google({
            clientId: process.env.GOOGLE_CLIENT_ID!.trim(),
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
          }),
        ]
      : []),
    Credentials({
      name: "Email and password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, request) {
        const parsed = credentialsSchema.safeParse(credentials);
        if (!parsed.success) {
          return null;
        }

        const { email, password } = parsed.data;
        const ip = request instanceof Request ? getClientIp(request) : "unknown";

        const [emailLimit, ipLimit] = await Promise.all([
          checkRateLimit(`login:email:${email}`, 10, 15 * 60),
          checkRateLimit(`login:ip:${ip}`, 30, 15 * 60),
        ]);
        if (!emailLimit.allowed || !ipLimit.allowed) {
          return null;
        }

        const [user] = await db
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
            role: users.role,
            avatar: users.avatar,
            passwordHash: users.passwordHash,
            isActive: users.isActive,
            sessionVersion: users.sessionVersion,
          })
          .from(users)
          .where(eq(users.email, email))
          .limit(1);

        if (!user || !user.isActive || !user.passwordHash) {
          return null;
        }

        const isValid = await bcrypt.compare(password, user.passwordHash);
        if (!isValid) {
          return null;
        }

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          avatar: user.avatar,
          sessionVersion: user.sessionVersion,
        };
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider === "google") {
        // Require verified email from Google before allowing allowlist lookup or linking
        if (profile?.email_verified !== true) {
          return "/login?error=AccessDenied";
        }

        const normalizedEmail = user.email?.trim().toLowerCase();
        if (!normalizedEmail || !account.providerAccountId) {
          return "/login?error=AccessDenied";
        }

        const [existing] = await db
          .select({
            id: users.id,
            name: users.name,
            role: users.role,
            isActive: users.isActive,
            googleId: users.googleId,
            avatar: users.avatar,
            sessionVersion: users.sessionVersion,
          })
          .from(users)
          .where(eq(users.email, normalizedEmail))
          .limit(1);

        if (!existing || !existing.isActive) {
          return "/login?error=NotInvited";
        }

        // Enforce immutable binding once a Google account ID is linked
        if (
          existing.googleId &&
          existing.googleId !== account.providerAccountId
        ) {
          return "/login?error=AccessDenied";
        }

        // Link Google OAuth account ID on first successful Google login
        if (!existing.googleId) {
          await db
            .update(users)
            .set({
              googleId: account.providerAccountId,
              updatedAt: new Date(),
            })
            .where(eq(users.id, existing.id));
        }

        user.id = existing.id;
        user.name = existing.name;
        user.role = existing.role;
        user.avatar = existing.avatar;
        user.sessionVersion = existing.sessionVersion;
      }

      return true;
    },
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.name = user.name;
        token.email = user.email;
        token.avatar = user.avatar ?? null;
        token.isActive = true;
        token.sessionVersion =
          typeof user.sessionVersion === "number" ? user.sessionVersion : 0;
        return token;
      }

      if (token.id && typeof token.id === "string") {
        const cached = jwtUserCache.get(token.id);
        if (cached && cached.expiresAt > Date.now()) {
          if (
            !cached.data ||
            !cached.data.isActive ||
            typeof token.sessionVersion !== "number" ||
            cached.data.sessionVersion !== token.sessionVersion
          ) {
            return {
              ...token,
              id: undefined,
              role: undefined,
              avatar: null,
              isActive: false,
              sessionVersion: undefined,
            };
          }
          token.name = cached.data.name;
          token.email = cached.data.email;
          token.role = cached.data.role;
          token.avatar = cached.data.avatar;
          token.isActive = true;
          return token;
        }

        try {
          const [dbUser] = await db
            .select({
              id: users.id,
              name: users.name,
              email: users.email,
              role: users.role,
              avatar: users.avatar,
              isActive: users.isActive,
              sessionVersion: users.sessionVersion,
            })
            .from(users)
            .where(eq(users.id, token.id))
            .limit(1);

          setJwtUserCache(
            token.id,
            dbUser
              ? {
                  name: dbUser.name,
                  email: dbUser.email,
                  role: dbUser.role,
                  avatar: dbUser.avatar ?? null,
                  isActive: dbUser.isActive,
                  sessionVersion: dbUser.sessionVersion,
                }
              : null
          );

          if (
            !dbUser ||
            !dbUser.isActive ||
            typeof token.sessionVersion !== "number" ||
            dbUser.sessionVersion !== token.sessionVersion
          ) {
            return {
              ...token,
              id: undefined,
              role: undefined,
              avatar: null,
              isActive: false,
              sessionVersion: undefined,
            };
          }

          token.name = dbUser.name;
          token.email = dbUser.email;
          token.role = dbUser.role;
          token.avatar = dbUser.avatar ?? null;
          token.isActive = true;
        } catch (err) {
          console.error("[auth] jwt user verification failed:", err);
          return {
            ...token,
            id: undefined,
            role: undefined,
            isActive: false,
            sessionVersion: undefined,
          };
        }
      }

      return token;
    },
    session: authConfig.callbacks.session,
  },
});
