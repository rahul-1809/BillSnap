import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

// Lightweight 30s cache inside jwt callback so navigating between pages doesn't hit Postgres on every session check.
// Sensitive mutations still verify live in requireRole().
const JWT_USER_CACHE_TTL_MS = 30_000;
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
    } | null;
  }
>();

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    }),
    Credentials({
      name: "Email and password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const parsed = credentialsSchema.safeParse(credentials);
        if (!parsed.success) {
          return null;
        }

        const { email, password } = parsed.data;
        const [user] = await db
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
            role: users.role,
            avatar: users.avatar,
            passwordHash: users.passwordHash,
            isActive: users.isActive,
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
        };
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider === "google") {
        const normalizedEmail = user.email?.trim().toLowerCase();
        if (!normalizedEmail) {
          return "/login?error=AccessDenied";
        }

        const [existing] = await db
          .select({
            id: users.id,
            name: users.name,
            role: users.role,
            isActive: users.isActive,
            googleId: users.googleId,
          })
          .from(users)
          .where(eq(users.email, normalizedEmail))
          .limit(1);

        if (!existing || !existing.isActive) {
          return "/login?error=NotInvited";
        }

        // Link Google OAuth account ID on first successful Google login
        if (!existing.googleId && account.providerAccountId) {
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
        return token;
      }

      if (token.id && typeof token.id === "string") {
        const cached = jwtUserCache.get(token.id);
        if (cached && cached.expiresAt > Date.now()) {
          if (!cached.data || !cached.data.isActive) {
            return {
              ...token,
              id: undefined,
              role: undefined,
              avatar: null,
              isActive: false,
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
            })
            .from(users)
            .where(eq(users.id, token.id))
            .limit(1);

          jwtUserCache.set(token.id, {
            expiresAt: Date.now() + JWT_USER_CACHE_TTL_MS,
            data: dbUser
              ? {
                  name: dbUser.name,
                  email: dbUser.email,
                  role: dbUser.role,
                  avatar: dbUser.avatar ?? null,
                  isActive: dbUser.isActive,
                }
              : null,
          });

          if (!dbUser || !dbUser.isActive) {
            return {
              ...token,
              id: undefined,
              role: undefined,
              avatar: null,
              isActive: false,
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
          };
        }
      }

      return token;
    },
    async session({ session, token }) {
      if (
        !token.id ||
        !token.role ||
        token.isActive === false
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
      }
      return session;
    },
  },
  trustHost: true,
});
