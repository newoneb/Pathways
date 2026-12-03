// Free-text goals → career paths (D-059). Plain code, safe in the browser: the goal field shows which path a
// typed goal is filed under as you type ("PE" → Private Equity, "banking at Goldman" → Investment Banking).

/** A career-path slug for a job title or a typed goal, or null. */
export function trackFrom(text: string): string | null {
  const s = text.toLowerCase();
  if (/quant/.test(s)) return /research/.test(s) ? "quant-research" : "quant-trading";
  if (/growth equity/.test(s)) return "growth-equity";
  if (/venture|\bvc\b/.test(s)) return "venture-capital";
  if (/transaction advisory|deal advisory|valuation/.test(s)) return "transaction-advisory";
  if (/private credit|credit invest|direct lending|debt strateg/.test(s)) return "private-credit";
  if (/investment bank|\bib\b|m&a|mergers|capital markets|restructuring|leveraged finance/.test(s)) return "investment-banking";
  if (/private equity|search fund|buyout/.test(s)) return "private-equity";
  if (/equity research/.test(s)) return "equity-research";
  if (/hedge fund/.test(s)) return "hedge-funds";
  if (/family office/.test(s)) return "family-office";
  if (/wealth|private bank|private client/.test(s)) return "wealth-management";
  if (/asset management|investment management|investment analyst|portfolio/.test(s)) return "asset-management";
  if (/real estate|\breit\b/.test(s)) return "real-estate";
  if (/commercial bank|corporate bank|credit analyst/.test(s)) return "commercial-banking";
  if (/sales (and|&) trading|global markets|trading/.test(s)) return "sales-trading";
  if (/audit|assurance|\btax\b|accounting/.test(s)) return "accounting-audit";
  if (/actuar|insurance/.test(s)) return "actuarial-insurance";
  if (/consult/.test(s)) return "management-consulting";
  if (/corporate development|corp dev/.test(s)) return "corporate-development";
  if (/corporate finance|fp&a|financial planning|finance intern/.test(s)) return "corporate-finance";
  if (/chief of staff/.test(s)) return "chief-of-staff";
  if (/strategy|bizops|business operations/.test(s)) return "strategy-operations";
  if (/data scien|data analy/.test(s)) return "data-science";
  if (/software|\bswe\b|machine learning|\b(full[- ]?stack|front[- ]?end|back[- ]?end|web|mobile|ios|android|app|game) developer|engineer/.test(s)) return "big-tech-swe";
  if (/product manag/.test(s)) return "product-management";
  if (/marketing|brand/.test(s)) return "marketing";
  if (/\bsales\b|account exec|business development/.test(s)) return "tech-sales";
  if (/policy|legislative|government|congress|senate/.test(s)) return "public-policy-government";
  if (/research (assistant|intern|fellow)/.test(s)) return "academic-research";
  if (/teach/.test(s)) return "teaching";
  return null;
}

export type TrackOption = { id: number; name: string; slug: string };

const ABBREVIATIONS: Record<string, string> = {
  ib: "investment-banking", pe: "private-equity", vc: "venture-capital", hf: "hedge-funds", mbb: "management-consulting",
  swe: "big-tech-swe", pm: "product-management", "s&t": "sales-trading", er: "equity-research", re: "real-estate",
};

/** The path a typed goal belongs to: an exact or prefix name match, a known abbreviation, then keyword rules. */
export function matchTrack(text: string, tracks: TrackOption[]): TrackOption | null {
  const q = text.trim().toLowerCase();
  if (!q) return null;
  const exact = tracks.find((t) => t.name.toLowerCase() === q);
  if (exact) return exact;
  const abbr = ABBREVIATIONS[q];
  if (abbr) return tracks.find((t) => t.slug === abbr) ?? null;
  const slug = trackFrom(q) ?? (/\b(bank|banking|banker)\b/.test(q) ? "investment-banking" : /med(ical)? school|medicine|doctor/.test(q) ? "med-school" : /law school|lawyer|\blaw\b/.test(q) ? "law-school" : /\bphd\b|doctorate/.test(q) ? "phd" : /startup|found/.test(q) ? "startup-founder" : null);
  if (slug) return tracks.find((t) => t.slug === slug) ?? null;
  const prefix = tracks.filter((t) => t.name.toLowerCase().startsWith(q));
  return prefix.length === 1 ? prefix[0] : null;
}

/** Paths whose name contains the typed text, best first. */
export function trackSuggestions(text: string, tracks: TrackOption[], limit = 8): TrackOption[] {
  const q = text.trim().toLowerCase();
  const matched = matchTrack(text, tracks);
  const list = tracks.filter((t) => !q || t.name.toLowerCase().includes(q)).sort((a, b) => Number(!a.name.toLowerCase().startsWith(q)) - Number(!b.name.toLowerCase().startsWith(q)) || a.name.localeCompare(b.name));
  return (matched ? [matched, ...list.filter((t) => t.id !== matched.id)] : list).slice(0, limit);
}
