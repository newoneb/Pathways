// Free-text goals → career paths (D-059). Plain code, safe in the browser: the goal field shows which path a
// typed goal is filed under as you type ("PE" → Private Equity, "banking at Goldman" → Investment Banking).

/**
 * A career-path slug for a job title or a typed goal, or null. Professions come first ("nurse", "attorney",
 * "economic consultant"), then finance (whose titles often name an industry group: "IB Analyst, Healthcare",
 * "Summer Analyst, Power & Energy"), then industries and everything else.
 */
export function trackFrom(text: string): string | null {
  const s = text.toLowerCase();
  // Medicine and health care professions
  // "AI Residency" and "Software Engineering Residency" are tech programs, not medical training.
  if (/residency|resident physician|\bmatch\b.*(residency|medicine)/.test(s) && !/software|engineer|\bai\b|machine learning|\bml\b|product|design|data|artist|writer|quant/.test(s)) return "residency";
  if (/dental school|\bdds\b|\bdmd\b|dentist/.test(s)) return "dental-school";
  if (/physician assistant|\bpa school\b|\bpa-c\b/.test(s)) return "physician-assistant";
  if (/\bnurs(e|es|ing)\b|\brn\b|\bbsn\b/.test(s)) return "nursing";
  if (/pharmacist|pharmacy|pharmd/.test(s)) return "pharmacy";
  if (/physical therap|\bdpt\b/.test(s)) return "physical-therapy";
  if (/public health|epidemiolog|\bmph\b/.test(s)) return "public-health";
  if (/clinical research|clinical trial/.test(s)) return "clinical-research";
  if (/health ?care (admin|management|operations)|hospital admin/.test(s)) return "healthcare-administration";
  if (/health ?care consult|life sciences consult/.test(s)) return "healthcare-consulting";
  if (/med(ical)? school|pre-?med|\bmedicine\b|\bdoctor\b|physician/.test(s)) return "med-school";
  // Economics (before law: "litigation consulting" is economics)
  if (/econ(omic)?s? consult|economic analysis|antitrust econom|litigation consult/.test(s)) return "economic-consulting";
  if (/federal reserve|\bthe fed\b|\bfed\b|central bank/.test(s)) return "federal-reserve-central-banking";
  // Law
  if (/clerkship|judicial clerk|law clerk/.test(s)) return "judicial-clerkship";
  if (/public interest|public defender|legal aid|civil rights law/.test(s)) return "public-interest-law";
  if (/big ?law|law firm|corporate law|litigat|attorney|lawyer|intellectual property|patent (agent|law|attorney)/.test(s)) return "big-law";
  if (/paralegal|legal assistant/.test(s)) return "paralegal";
  if (/compliance/.test(s)) return "compliance";
  if (/law school|\bjd\b|\blsat\b/.test(s)) return "law-school";
  // Finance
  if (/(technology|tech|\bit\b|digital|cloud) consult/.test(s)) return "technology-consulting";
  if (/restructuring advis|turnaround/.test(s)) return "restructuring-advisory";
  if (/\bquant(s|itative)?\b/.test(s)) return /research/.test(s) ? "quant-research" : "quant-trading"; // not "quantum"
  if (/growth equity/.test(s)) return "growth-equity";
  if (/\bventure|\bvc\b/.test(s)) return "venture-capital";
  if (/transaction advisory|deal advisory|\bvaluation/.test(s)) return "transaction-advisory"; // not "evaluation"
  if (/private credit|credit invest|direct lending|debt strateg/.test(s)) return "private-credit";
  if (/investment bank|\bib\b|m&a|mergers|capital markets|restructuring|leveraged finance/.test(s)) return "investment-banking";
  if (/private equity|search fund|buyout/.test(s)) return "private-equity";
  if (/equity research/.test(s)) return "equity-research";
  if (/hedge fund/.test(s)) return "hedge-funds";
  if (/family office/.test(s)) return "family-office";
  if (/\bwealth|private bank|private client|financial advis|financial plann/.test(s)) return "wealth-management";
  if (/asset management|investment management|investment analyst|portfolio/.test(s)) return /real estate/.test(s) ? "real-estate-asset-management" : "asset-management";
  if (/biotech|pharmaceutical|\bpharma\b|life sciences|medtech|medical device/.test(s)) return "biotech-pharma";
  // Real estate
  if (/real estate develop|\bdevelopment\b.*real estate|property develop/.test(s)) return "real-estate-development";
  if (/brokerage|\bleasing|real estate (agent|broker|sales)|realtor/.test(s)) return "real-estate-brokerage-leasing";
  if (/real estate|\breit\b|\bproperty\b/.test(s)) return "real-estate";
  if (/commercial bank|corporate bank|credit analyst/.test(s)) return "commercial-banking";
  if (/sales (and|&) trading|global markets|\btrading\b/.test(s) && !/trading cards?|software|engineer|developer/.test(s)) return "sales-trading";
  if (/\btax\b/.test(s)) return "tax";
  // "Quality Assurance" is testing, not audit.
  if (/audit|accounting|\bcpa\b|accountant/.test(s) || (/assurance/.test(s) && !/quality assurance|mission assurance|\bqa\b|software|engineer/.test(s))) return "accounting-audit";
  if (/underwrit/.test(s)) return "insurance-underwriting";
  if (/actuar|insurance/.test(s)) return "actuarial-insurance";
  if (/\brisk\b/.test(s)) return "risk-management";
  if (/consult/.test(s)) return "management-consulting";
  // Corporate
  if (/corporate development|corp dev/.test(s)) return "corporate-development";
  if (/corporate finance|fp&a|financial planning|finance intern/.test(s)) return "corporate-finance";
  if (/rotational|leadership development program|\bldp\b/.test(s)) return "corporate-rotational-programs";
  if (/chief of staff/.test(s)) return "chief-of-staff";
  if (/supply chain|logistics|procurement|operations analyst/.test(s)) return "supply-chain-operations";
  if (/human resources|\bhr\b|recruiter|talent acquisition|people ops/.test(s)) return "hr-recruiting";
  if (/strategy|bizops|business operations/.test(s)) return "strategy-operations";
  // Tech
  if (/machine learning|\bml\b|\bai\b|artificial intelligence/.test(s)) return "machine-learning-ai";
  if (/cyber|security engineer|infosec/.test(s)) return "cybersecurity";
  if (/data analy|business intelligence/.test(s)) return "data-analytics";
  if (/data scien|operations research/.test(s)) return "data-science";
  if (/product design|\bux\b|\bui\b|user experience|interaction design/.test(s)) return "product-design-ux";
  // Engineering and architecture (before the software rule, which reads any "engineer")
  if (/mechanical|aerospace|aeronautic/.test(s)) return "mechanical-aerospace-engineering";
  if (/\bcivil engineer|structural|environmental engineer/.test(s)) return "civil-environmental-engineering";
  if (/electrical|hardware (development |design )?engineer|\basic\b|\bfpga\b|silicon|semiconductor|circuit design|chip design/.test(s)) return "electrical-engineering";
  if (/chemical engineer/.test(s)) return "chemical-engineering";
  if (/manufacturing|industrial engineer|process engineer|quality engineer|production engineer|reliability engineer/.test(s)) return "industrial-manufacturing-engineering";
  if (/\barchitect/.test(s) && !/software|solutions?|cloud|data|enterprise|systems?|security|network|technical|platform|infrastructure|\bai\b|\bml\b/.test(s)) return "architecture";
  if (/urban plan|city plan/.test(s)) return "urban-planning";
  if (/\benergy\b|climate|renewable|sustainab|clean ?tech/.test(s)) return "energy-climate";
  if (/software|\bswe\b|\b(full[- ]?stack|front[- ]?end|back[- ]?end|web|mobile|ios|android|app|game) developer|engineer/.test(s)) return "big-tech-swe";
  if (/product manag/.test(s)) return "product-management";
  if (/brand manag/.test(s)) return "brand-management";
  if (/marketing|brand|market research|consumer insights/.test(s)) return "marketing";
  if (/business development|partnerships/.test(s)) return "business-development";
  if (/\bsales\b|account exec/.test(s)) return "tech-sales";
  // Media and sports
  if (/journalis|reporter|newsroom|correspondent/.test(s)) return "journalism";
  if (/publishing|editorial|\beditor\b/.test(s)) return "publishing-editorial";
  if (/talent agen|\bcaa\b|\bwme\b|\buta\b|agency assistant/.test(s)) return "talent-agencies";
  if (/\bfilm\b|television|\btv\b|entertainment|hollywood|producer|production assistant/.test(s)) return "film-tv";
  if (/public relations|\bpr\b|\bcommunications\b/.test(s)) return "pr-communications";
  if (/graphic design/.test(s)) return "graphic-design";
  if (/\bsports?\b/.test(s)) return "sports-business";
  // Government, policy, nonprofits, the military
  if (/foreign service|diplomac|state department/.test(s)) return "foreign-service-diplomacy";
  if (/capitol hill|congress|senate|legislative|campaign|politic/.test(s)) return "capitol-hill-politics";
  if (/military|\barmy\b|\bnavy\b|marine corps|\bmarines\b|air force|\brotc\b|officer candidate/.test(s)) return "military";
  if (/intelligence (analyst|officer|community|agency)|national security|\bcia\b|\bnsa\b|\bfbi\b/.test(s)) return "intelligence-national-security";
  if (/nonprofit|non-profit|social impact|philanthrop|\bngo\b/.test(s)) return "nonprofit-social-impact";
  if (/policy|government/.test(s)) return "public-policy-government";
  // Research and education
  if (/professor|faculty|academi(a|c career)/.test(s)) return "professor";
  if (/scientific research|research scientist|\blab\b|laboratory/.test(s)) return "scientific-research";
  if (/research (assistant|intern|fellow)/.test(s)) return "academic-research";
  if (/teach/.test(s)) return "teaching";
  return null;
}

export type TrackOption = { id: number; name: string; slug: string };

const ABBREVIATIONS: Record<string, string> = {
  ib: "investment-banking", pe: "private-equity", vc: "venture-capital", hf: "hedge-funds", mbb: "management-consulting",
  swe: "big-tech-swe", pm: "product-management", "s&t": "sales-trading", er: "equity-research", re: "real-estate",
  med: "med-school", md: "med-school", law: "law-school", biglaw: "big-law", "big law": "big-law", econ: "economic-consulting", "econ consulting": "economic-consulting",
  acct: "accounting-audit", cpa: "accounting-audit", big4: "accounting-audit", "big 4": "accounting-audit", ux: "product-design-ux", ml: "machine-learning-ai",
  ai: "machine-learning-ai", pa: "physician-assistant", rn: "nursing", pt: "physical-therapy", mph: "public-health", fed: "federal-reserve-central-banking",
  hill: "capitol-hill-politics", pr: "pr-communications", cre: "real-estate", "real estate development": "real-estate-development",
};

/** The path a typed goal belongs to: an exact or prefix name match, a known abbreviation, then keyword rules. */
export function matchTrack(text: string, tracks: TrackOption[]): TrackOption | null {
  const q = text.trim().toLowerCase();
  if (!q) return null;
  const exact = tracks.find((t) => t.name.toLowerCase() === q);
  if (exact) return exact;
  const abbr = ABBREVIATIONS[q];
  if (abbr) return tracks.find((t) => t.slug === abbr) ?? null;
  // Rule first, then broader fallbacks, using the first path that exists ("lawyer" is Big Law, or Law School without it).
  const candidates = [
    trackFrom(q),
    /attorney|lawyer|\blaw\b/.test(q) ? "law-school" : null,
    /\b(bank|banking|banker)\b/.test(q) ? "investment-banking" : null,
    /\bphd\b|doctorate/.test(q) ? "phd" : null,
    /startup|found/.test(q) ? "startup-founder" : null,
    /\bmba\b|business school/.test(q) ? "mba" : null,
  ].filter((x): x is string => Boolean(x));
  for (const slug of candidates) {
    const hit = tracks.find((t) => t.slug === slug);
    if (hit) return hit;
  }
  if (candidates.length) return null;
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
