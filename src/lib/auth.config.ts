import type { NextAuthConfig } from "next-auth";

/**
 * Edge-safe Auth.js configuration shared with proxy.ts.
 * Must NOT import database drivers, Drizzle, or bcryptjs.
 *
 * Note 1: Passing explicit `trustHost: false` overrides @auth/core's AUTH_URL fallback
 * and triggers UntrustedHost on every request, so trust hosts when AUTH_TRUST_HOST=true
 * or when an explicit AUTH_URL is configured.
 *
 * Note 2: Include the `session` callback here so `proxy.ts` preserves custom JWT claims
 * (`id`, `role`, `sessionVersion`, `isActive`). Without it, Auth.js drops `token.id` and
 * `proxy.ts` rejects every authenticated user with 401 / redirect loop.
 */
export const authConfig = {
  session: {
    strategy: "jwt",
    maxAge: 7 * 24 * 60 * 60, // 7 days
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  providers: [],
  trustHost:
    process.env.AUTH_TRUST_HOST === "true" ||
    Boolean(process.env.AUTH_URL?.trim()),
  callbacks: {
    async session({ session, token }) {
      if (
        !token.id ||
        !token.role ||
        token.isActive === false ||
        typeof token.sessionVersion !== "number"
      ) {
        return {
          ...session,
          user: undefined as unknown as typeof session.user,
        };
      }

      if (session.user) {
        session.user.id = token.id;
        session.user.role = token.role;
        if (typeof token.name === "string") {
          session.user.name = token.name;
        }
        if (typeof token.email === "string") {
          session.user.email = token.email;
        }
        session.user.avatar = token.avatar ?? null;
        session.user.sessionVersion = token.sessionVersion;
      }
      return session;
    },
  },
} satisfies NextAuthConfig;
