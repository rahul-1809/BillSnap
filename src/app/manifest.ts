import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BillSnap",
    short_name: "BillSnap",
    description: "Simple company expense capture, review, and reporting.",
    start_url: "/",
    display: "standalone",
    background_color: "#F7F7F5",
    theme_color: "#1B1B1B",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/icons/billsnap-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/billsnap-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/billsnap-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
