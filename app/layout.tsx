import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { DemoStrip } from "@/components/DemoStrip";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { siteUrl } from "@/lib/env";
import { VIA_SCRIPT } from "@/lib/via";
import "./globals.css";

// Self-hosted Inter (variable weight and optical size, SIL Open Font License, see app/fonts), the brand's
// product face (D-071). Latin loads up front; the extended-Latin file loads only on pages that need it.
const inter = localFont({ src: "./fonts/inter-latin.woff2", weight: "100 900", variable: "--font-inter", display: "swap", adjustFontFallback: "Arial" });
const interExt = localFont({ src: "./fonts/inter-latin-ext.woff2", weight: "100 900", variable: "--font-inter-ext", display: "swap", preload: false, adjustFontFallback: false });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "Aheadways: where people actually went next", template: "%s · Aheadways" },
  description: "Where people went after banks, funds, consulting firms, tech companies and schools, including after an offer didn't come. Counted from verified paths; every figure covers five people or more.",
  openGraph: { siteName: "Aheadways", type: "website" },
};

export const viewport: Viewport = { themeColor: "#F4F1E9", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${interExt.variable}`}>
      <body className="flex min-h-screen flex-col antialiased">
        {/* Launch-play tags (D-072): keeps ?via=<tag> from an outside link for 30 days, nothing else. */}
        <script dangerouslySetInnerHTML={{ __html: VIA_SCRIPT }} />
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:bg-ink focus:px-3 focus:py-2 focus:text-white">
          Skip to content
        </a>
        <Header />
        <DemoStrip />
        <main id="main" className="wrap flex-1 pb-20 pt-8 sm:pt-12">
          {children}
        </main>
        <Footer />
      </body>
    </html>
  );
}
