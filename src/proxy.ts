import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { authConfig } from "@/lib/auth.config";

const { auth } = NextAuth(authConfig);

const PUBLIC_EXACT_PATHS = new Set(["/login", "/setup", "/api/health"]);
const PUBLIC_PREFIXES = ["/api/auth/"];
const MAX_UPLOAD_REQUEST_BYTES = 17 * 1024 * 1024; // 15 MB file + 2 MB multipart overhead

function isPublicPath(pathname: string): boolean {
  if (PUBLIC_EXACT_PATHS.has(pathname)) {
    return true;
  }
  return PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

/**
 * Default-deny request proxy (Next.js 16 replacement for middleware.ts).
 * Every route and API endpoint not explicitly allowlisted requires a valid
 * encrypted Auth.js session cookie. Protected routes still call requireRole()
 * for live DB role, active-status, and sessionVersion checks.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const session = await auth();
  if (!session?.user?.id) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  // Reject oversized uploads before Next.js buffers them in proxy
  if (pathname === "/api/expenses/upload" && request.method === "POST") {
    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader) {
      const contentLength = Number.parseInt(contentLengthHeader, 10);
      if (
        Number.isFinite(contentLength) &&
        contentLength > MAX_UPLOAD_REQUEST_BYTES
      ) {
        return NextResponse.json(
          {
            error:
              "File exceeds the 15 MB limit. Please upload a smaller image or PDF.",
          },
          { status: 413, headers: { "Cache-Control": "no-store" } }
        );
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icons/|brand/|avatars/|sw.js|manifest.webmanifest).*)",
  ],
};
