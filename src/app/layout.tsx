import type { Metadata, Viewport } from "next";
import { Libre_Caslon_Display, Poppins } from "next/font/google";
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
  title: "BillSnap — Granford Hospitality",
  description:
    "Internal expense capture, review, and reporting for Granford Hospitality.",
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
        {children}
      </body>
    </html>
  );
}
