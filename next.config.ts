import type { NextConfig } from "next";

const baseSecurityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(), geolocation=()",
  },
];

const appCspHeader = {
  key: "Content-Security-Policy",
  value: [
    "default-src 'self'",
    "img-src 'self' data: blob: https://*.r2.cloudflarestorage.com",
    "frame-src 'self' https://*.r2.cloudflarestorage.com",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "connect-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; "),
};

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  experimental: {
    // Allow 15 MB bill uploads + multipart overhead through Next.js 16 proxy buffering
    proxyClientMaxBodySize: "20mb",
    // Cache visited dynamic pages client-side for 60s so repeat tab switches are instant (0ms)
    // Mutations (submit/approve/send back/reject/delete) still call router.refresh() to stay live
    staleTimes: {
      dynamic: 60,
      static: 300,
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: baseSecurityHeaders,
      },
      {
        // Exclude /api/exports so HTML report downloads retain `Content-Security-Policy: sandbox`
        source: "/((?!api/exports(?:/|$)).*)",
        headers: [appCspHeader],
      },
      {
        source: "/setup",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
    ];
  },
};

export default nextConfig;
