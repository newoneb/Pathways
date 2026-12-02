// Pure Wrapped card logic, safe to use in the browser (no database imports).

export type WrappedStats = {
  cycle: number;
  applications: number; firms: number; tests: number; firstRounds: number; finals: number; offers: number; rejections: number;
  conversations: number; referrals: number; busiestMonth: string | null; longestDays: number | null;
  acceptedFirm: string | null; offerFirms: string[]; tracks: string[]; pivot: string | null; firstOfferMonth: string | null;
};

/** The fields a card can show. Firm names are separate and off by default. */
export const FIELDS = [
  ["applications", "Applications sent", true],
  ["firstRounds", "First-round interviews", true],
  ["finals", "Final rounds and superdays", true],
  ["offers", "Offers", true],
  ["conversations", "Networking conversations", true],
  ["referrals", "Referrals", false],
  ["rejections", "Rejections survived", false],
  ["busiestMonth", "Busiest month", false],
  ["longestDays", "Longest process (days)", false],
  ["pivot", "Your pivot", false],
  ["tracks", "What you went for", false],
  ["acceptedFirm", "Where you're going (firm name)", false],
] as const;
export type FieldKey = (typeof FIELDS)[number][0];

export type CardData = { cycle: number; headline: string; items: { label: string; value: string }[]; theme: "ink" | "green" | "paper" };

export function buildCard(stats: WrappedStats, chosen: string[], theme: string, headline?: string): CardData {
  const items: { label: string; value: string }[] = [];
  for (const [key, label] of FIELDS) {
    if (!chosen.includes(key)) continue;
    const v = stats[key as keyof WrappedStats];
    if (v === null || v === undefined || (Array.isArray(v) && !v.length)) continue;
    items.push({ label, value: Array.isArray(v) ? v.slice(0, 2).join(" and ") : String(v) });
  }
  const clean = (headline ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  return { cycle: stats.cycle, headline: clean || `My ${stats.cycle} recruiting, wrapped`, items: items.slice(0, 8), theme: theme === "green" || theme === "paper" ? theme : "ink" };
}

