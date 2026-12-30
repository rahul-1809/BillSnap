import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BillSnap — Granford Hospitality",
    short_name: "BillSnap",
    description:
      "Internal expense capture, review, and reporting for Granford Hospitality.",
    start_url: "/",
    display: "standalone",
    background_color: "#F7F7F5",
    theme_color: "#1B1B1B",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
