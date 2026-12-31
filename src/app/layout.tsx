import type { Metadata, Viewport } from "next";
import { Libre_Caslon_Display, Poppins } from "next/font/google";
import { ServiceWorkerRegister } from "@/components/pwa/service-worker-register";
import "./globals.css";

const libreCaslonDisplay = Libre_Caslon_Display({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-heading",
  display: "swap",
});

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-body",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.AUTH_URL || "https://billsnap-web-production.up.railway.app"
  ),
  title: "BillSnap",
  description: "Simple company expense capture, review, and reporting.",
  applicationName: "BillSnap",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "BillSnap",
  },
  openGraph: {
    title: "BillSnap",
    description: "Simple company expense capture, review, and reporting.",
    siteName: "BillSnap",
    type: "website",
    images: [
      {
        url: "/icons/billsnap-512.png",
        width: 512,
        height: 512,
        alt: "BillSnap",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: "BillSnap",
    description: "Simple company expense capture, review, and reporting.",
    images: ["/icons/billsnap-512.png"],
  },
  icons: {
    icon: [
      { url: "/icons/billsnap-favicon-64.png", sizes: "64x64", type: "image/png" },
      { url: "/icons/billsnap-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/billsnap-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/billsnap-apple-180.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#1B1B1B",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${libreCaslonDisplay.variable} ${poppins.variable}`}
    >
      <body className="min-h-screen bg-[var(--color-background)] text-[var(--color-text)] font-sans antialiased">
        <ServiceWorkerRegister />
        {children}
      </body>
    </html>
  );
}
