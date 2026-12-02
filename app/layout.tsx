import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { siteUrl } from "@/lib/env";
import "./globals.css";

// Self-hosted variable fonts (SIL Open Font License, see app/fonts). Latin loads up front;
// the extended-Latin files load only on pages that need their characters.
const newsreader = localFont({ src: "./fonts/newsreader-latin.woff2", weight: "200 800", variable: "--font-newsreader", display: "swap", preload: false, adjustFontFallback: "Times New Roman" });
const newsreaderExt = localFont({ src: "./fonts/newsreader-latin-ext.woff2", weight: "200 800", variable: "--font-newsreader-ext", display: "swap", preload: false, adjustFontFallback: false });
const franklin = localFont({ src: "./fonts/franklin-latin.woff2", weight: "100 900", variable: "--font-franklin", display: "swap", adjustFontFallback: "Arial" });
const franklinExt = localFont({ src: "./fonts/franklin-latin-ext.woff2", weight: "100 900", variable: "--font-franklin-ext", display: "swap", preload: false, adjustFontFallback: false });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "Exits: where people actually went next", template: "%s · Exits" },
  description: "Where people went after banks, funds, consulting firms, tech companies and schools, including after an offer didn't come. Counted from verified paths; every figure covers five people or more.",
  openGraph: { siteName: "Exits", type: "website" },
};

export const viewport: Viewport = { themeColor: "#fbfbf8", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${newsreader.variable} ${newsreaderExt.variable} ${franklin.variable} ${franklinExt.variable}`}>
      <body className="flex min-h-screen flex-col antialiased">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:bg-ink focus:px-3 focus:py-2 focus:text-white">
          Skip to content
        </a>
        <Header />
        <main id="main" className="wrap flex-1 pb-20 pt-8 sm:pt-12">
          {children}
        </main>
        <Footer />
      </body>
    </html>
  );
}
