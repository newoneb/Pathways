// Every career path on Exits, grouped by industry (D-066), with how many internships are open for each now.
import { and, eq, sql } from "drizzle-orm";
import * as t from "../db/schema";
import { BOARD_FIELDS, currentCycle } from "./board";
import type { Db } from "./db";
import { SECTOR_ORDER, type Sector, sectorName, sectorOf } from "./rollup";

export type CareerPath = { id: number; slug: string; name: string; open: number; boardField: string | null };
export type CareerSector = { id: Sector; name: string; paths: CareerPath[] };

/** One line per industry for the directory and the homepage. */
export const SECTOR_BLURBS: Record<Sector, string> = {
  finance: "Banking, investing, trading, insurance and the rest of Wall Street and LaSalle Street.",
  realestate: "Investing in, developing, leasing and managing buildings.",
  consulting: "Strategy, economics, accounting, tax and deal advisory.",
  corporate: "Finance, strategy, marketing, sales and operations inside companies.",
  tech: "Software, data, AI, product and starting something.",
  health: "Medicine, nursing, public health, hospitals and biotech.",
  law: "Law firms, courts, public interest and compliance.",
  public: "Government, central banks, diplomacy, the military and nonprofits.",
  research: "Research, academia and teaching.",
  media: "Journalism, publishing, film and TV, PR, design and sports.",
  industry: "Engineering, architecture, planning and energy.",
  school: "Graduate and professional school.",
};

// Professional schools sit with the field they lead into.
const SCHOOL_SECTOR: Record<string, Sector> = { "med-school": "health", "dental-school": "health", "law-school": "law", phd: "research" };

export async function careerDirectory(db: Db, now = new Date()): Promise<CareerSector[]> {
  const cycle = currentCycle(now);
  const paths = await db.select({ id: t.tracks.id, slug: t.tracks.slug, name: t.tracks.name, family: t.tracks.targetFamily }).from(t.tracks).orderBy(t.tracks.name);
  const counts = await db
    .select({ trackId: t.postings.trackId, n: sql<number>`count(*)::int` })
    .from(t.postings)
    .where(and(eq(t.postings.status, "open"), sql`${t.postings.cycleYear} in (${cycle - 1}, ${cycle})`))
    .groupBy(t.postings.trackId);
  const open = new Map(counts.map((c) => [c.trackId, Number(c.n)]));
  const by = new Map<Sector, CareerPath[]>();
  for (const p of paths) {
    const sector = SCHOOL_SECTOR[p.slug] ?? (p.family ? sectorOf(p.family)?.id : null) ?? (/school|mba|phd|master/i.test(p.name) ? "school" : "corporate");
    const boardField = BOARD_FIELDS.find((f) => f.key && f.tracks.includes(p.slug))?.key ?? null;
    (by.get(sector) ?? by.set(sector, []).get(sector)!).push({ id: p.id, slug: p.slug, name: p.name, open: open.get(p.id) ?? 0, boardField });
  }
  return SECTOR_ORDER.filter((s) => by.has(s)).map((s) => ({ id: s, name: sectorName(s), paths: by.get(s)! }));
}
