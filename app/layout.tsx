import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { siteUrl } from "@/lib/env";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "Exits: where people like you actually ended up", template: "%s · Exits" },
  description: "Real career paths, including what happened when Plan A didn't work out. Exits by firm, Plan B routes and honest odds for people like you.",
  openGraph: { siteName: "Exits", type: "website" },
};

export const viewport: Viewport = { themeColor: "#faf8f3", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <Header />
        <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-6">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
