import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  experimental: {
    // Cache visited dynamic pages client-side for 60s so repeat tab switches are instant (0ms)
    // Mutations (submit/approve/send back/reject/delete) still call router.refresh() to stay live
    staleTimes: {
      dynamic: 60,
      static: 300,
    },
  },
};

export default nextConfig;
