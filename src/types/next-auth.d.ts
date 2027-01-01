import type { UserRole } from "@/db/schema";
import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface User {
    id?: string;
    role?: UserRole;
    avatar?: string | null;
    sessionVersion?: number;
  }

  interface Session {
    user: {
      id: string;
      name: string;
      email: string;
      role: UserRole;
      avatar?: string | null;
      sessionVersion?: number;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: UserRole;
    avatar?: string | null;
    isActive?: boolean;
    sessionVersion?: number;
  }
}
