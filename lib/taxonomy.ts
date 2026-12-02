// Fixed vocabularies shared by the form, validation, recompute and labels.

export const GPA_BANDS = ["<3.0", "3.0-3.39", "3.4-3.69", "3.7-3.89", "3.9+"] as const; // D-011
export type GpaBand = (typeof GPA_BANDS)[number];
export const gpaBandIndex = (band: string) => GPA_BANDS.indexOf(band as GpaBand); // 0..4, used by §17.1
export const GPA_LABELS: Record<GpaBand, string> = {
  "<3.0": "Under 3.0",
  "3.0-3.39": "3.0–3.39",
  "3.4-3.69": "3.4–3.69",
  "3.7-3.89": "3.7–3.89",
  "3.9+": "3.9+",
};

export const DEGREE_LEVELS = ["associate", "bachelors", "masters", "professional", "doctoral"] as const;
export type DegreeLevel = (typeof DEGREE_LEVELS)[number];

export const STAGES = ["applied", "interviewed", "final_round", "offer"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABELS: Record<Stage, string> = {
  applied: "Applied",
  interviewed: "Interviewed",
  final_round: "Final round",
  offer: "Got an offer",
};

export const OUTCOMES = ["offer_accepted", "offer_declined", "no_offer", "withdrew"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const OUTCOME_LABELS: Record<Outcome, string> = {
  offer_accepted: "Got an offer and took it",
  offer_declined: "Got an offer, declined",
  no_offer: "No offer",
  withdrew: "Withdrew",
};

export const ORG_TYPES = ["bank", "consulting", "pe", "hf", "vc", "corp", "startup", "gov", "nonprofit", "school", "other"] as const;
export type OrgType = (typeof ORG_TYPES)[number];
export const ORG_TYPE_LABELS: Record<OrgType, string> = {
  bank: "Bank",
  consulting: "Consulting firm",
  pe: "Private equity firm",
  hf: "Hedge fund / trading firm",
  vc: "Venture capital firm",
  corp: "Company",
  startup: "Startup",
  gov: "Government",
  nonprofit: "Nonprofit",
  school: "Graduate school",
  other: "Other",
};

/** Fixed interest list (spec §13: interests[] from a fixed list). */
export const INTERESTS = [
  "deals", "markets", "investing", "strategy", "operations", "technology", "product", "engineering",
  "data", "research", "healthcare", "law", "policy", "entrepreneurship", "impact", "real-estate", "media", "education",
] as const;
export type Interest = (typeof INTERESTS)[number];

export const COMP_BANDS = ["<60k", "60-100k", "100-150k", "150-200k", "200-300k", "300-500k", "500k+"] as const;
export const HOURS_BANDS = ["<45", "45-55", "55-70", "70-85", "85+"] as const;

/** CIP 2020 two-digit families (majors). */
export const CIP2: Record<string, string> = {
  "01": "Agriculture", "03": "Natural Resources", "04": "Architecture", "05": "Area & Ethnic Studies",
  "09": "Communications", "10": "Communications Technologies", "11": "Computer Science", "12": "Culinary & Personal Services",
  "13": "Education", "14": "Engineering", "15": "Engineering Technologies", "16": "Foreign Languages",
  "19": "Family & Consumer Sciences", "22": "Legal Studies", "23": "English", "24": "Liberal Arts",
  "25": "Library Science", "26": "Biology", "27": "Mathematics & Statistics", "29": "Military Technologies",
  "30": "Interdisciplinary Studies", "31": "Parks & Recreation", "38": "Philosophy & Religion", "39": "Theology",
  "40": "Physical Sciences", "41": "Science Technologies", "42": "Psychology", "43": "Criminal Justice",
  "44": "Public Administration", "45": "Social Sciences (incl. Economics)", "46": "Construction Trades",
  "47": "Mechanics & Repair", "48": "Precision Production", "49": "Transportation", "50": "Visual & Performing Arts",
  "51": "Health Professions", "52": "Business", "54": "History",
};

/** NAICS sectors as used by Census PSEO and J2J (ranges keep their Census codes). */
export const NAICS2: Record<string, string> = {
  "11": "Agriculture", "21": "Mining & Energy Extraction", "22": "Utilities", "23": "Construction",
  "31-33": "Manufacturing", "42": "Wholesale Trade", "44-45": "Retail", "48-49": "Transportation & Warehousing",
  "51": "Information & Media", "52": "Finance & Insurance", "53": "Real Estate", "54": "Professional & Technical Services",
  "55": "Management of Companies", "56": "Administrative Services", "61": "Education", "62": "Health Care",
  "71": "Arts & Recreation", "72": "Hospitality & Food", "81": "Other Services", "92": "Public Administration",
};

export function naicsLabel(code: string): string {
  return NAICS2[code] ?? (["31", "32", "33"].includes(code) ? NAICS2["31-33"] : ["44", "45"].includes(code) ? NAICS2["44-45"] : ["48", "49"].includes(code) ? NAICS2["48-49"] : `NAICS ${code}`);
}

export const TIER_LABELS: Record<number, string> = {
  0: "School not listed",
  1: "Most selective schools",
  2: "Highly selective schools",
  3: "Selective schools",
  4: "Other schools",
};

export function titleCase(s: string): string {
  return s.replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(And|Of|The|For|In|At)\b/g, (m) => m.toLowerCase()).replace(/\b(Ib|Pe|Vc|Mba|Md|Jd|Phd|Ma|Fp&a|Tas)\b/gi, (m) => m.toUpperCase());
}

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
/** "DE" → "Germany". Falls back to the code for anything Intl doesn't know. */
export function countryName(code: string | null | undefined): string {
  if (!code) return "";
  try {
    return regionNames.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}
