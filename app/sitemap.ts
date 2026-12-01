// Spec §18: generated from pages above the privacy threshold only.
import type { MetadataRoute } from "next";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/env";
import { sitemapEntries } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const paths = await sitemapEntries(await getDb());
  return paths.map((p) => ({ url: `${base}${p}`, changeFrequency: "daily", priority: p === "/" ? 1 : p.startsWith("/plan-b") ? 0.9 : 0.7 }));
}
