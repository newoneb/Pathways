// Named groups for less common destinations (D-062; fields and sectors widened in D-066). A destination with fewer than five verified people
// can't be shown on its own, but it can be counted inside a broader group that does reach five:
//   exact role ("Hedge Fund Analyst · Hedge fund")  →  field ("Hedge funds & trading")  →  sector ("Finance")
// so a reader sees the 3rd, 4th and 5th places people went instead of one "other" bucket. Every group shown
// still has five verified people or more (lib/privacy.ts applies the rule; this file only names the groups).
import { parseNode } from "./nodes";
import { ORG_TYPE_PLURALS, type OrgType } from "./taxonomy";

type Sector = "finance" | "realestate" | "consulting" | "corporate" | "tech" | "health" | "law" | "public" | "research" | "media" | "industry" | "school";
const SECTORS: Record<Sector, { name: string; other: string }> = {
  finance: { name: "Finance", other: "Other finance" },
  realestate: { name: "Real estate", other: "Other real estate" },
  consulting: { name: "Consulting, accounting and advisory", other: "Other consulting, accounting and advisory" },
  corporate: { name: "Corporate roles", other: "Other corporate roles" },
  tech: { name: "Tech and startups", other: "Other tech and startup roles" },
  health: { name: "Medicine and health care", other: "Other medicine and health care" },
  law: { name: "Law", other: "Other legal roles" },
  public: { name: "Government, policy and nonprofits", other: "Other government, policy and nonprofit roles" },
  research: { name: "Research and education", other: "Other research and education" },
  media: { name: "Media, arts and sports", other: "Other media, arts and sports" },
  industry: { name: "Engineering, architecture and energy", other: "Other engineering, architecture and energy" },
  school: { name: "Graduate school", other: "Other graduate study" },
};

type Field = { name: string; sector: Sector };
const F = (name: string, sector: Sector): Field => ({ name, sector });
const FIELDS = {
  ib: F("Investment banking", "finance"),
  pe: F("Private equity and growth equity", "finance"),
  hf: F("Hedge funds and trading", "finance"),
  vc: F("Venture capital", "finance"),
  am: F("Asset management and research", "finance"),
  credit: F("Credit and commercial banking", "finance"),
  insurance: F("Insurance and risk", "finance"),
  re: F("Real estate investing", "realestate"),
  redev: F("Real estate development", "realestate"),
  rebroker: F("Real estate brokerage and leasing", "realestate"),
  consulting: F("Management consulting", "consulting"),
  econ: F("Economic consulting", "consulting"),
  accounting: F("Accounting and tax", "consulting"),
  advisory: F("Transaction, valuation and restructuring advisory", "consulting"),
  corpfin: F("Corporate finance and strategy", "corporate"),
  marketing: F("Marketing and brand management", "corporate"),
  sales: F("Sales and business development", "corporate"),
  ops: F("Operations and supply chain", "corporate"),
  people: F("HR and recruiting", "corporate"),
  tech: F("Software and AI engineering", "tech"),
  product: F("Product and design", "tech"),
  data: F("Data science and analytics", "tech"),
  startups: F("Startups", "tech"),
  physicians: F("Physicians", "health"),
  clinical: F("Nursing, pharmacy and allied health", "health"),
  healthadmin: F("Public health and health care management", "health"),
  biotech: F("Biotech and pharma", "health"),
  law: F("Law", "law"),
  legalsupport: F("Paralegal and compliance", "law"),
  policy: F("Government and policy", "public"),
  security: F("Military and national security", "public"),
  nonprofit: F("Nonprofits and social impact", "public"),
  research: F("Research and academia", "research"),
  teaching: F("Teaching", "research"),
  journalism: F("Journalism and publishing", "media"),
  entertainment: F("Film, TV, music and talent", "media"),
  comms: F("PR and communications", "media"),
  design: F("Graphic design", "media"),
  sports: F("Sports business", "media"),
  engineering: F("Engineering", "industry"),
  architecture: F("Architecture and urban planning", "industry"),
  energy: F("Energy and climate", "industry"),
  grad: F("Graduate school", "school"),
} as const;
type FieldId = keyof typeof FIELDS;

/** Role family → field. Generic titles ("analyst", "vice president") have none and fall back to the employer type. */
const FIELD_OF_FAMILY: Record<string, FieldId> = {
  "investment banking analyst": "ib", "investment banking associate": "ib", "investment banking vice president": "ib", "investment banking managing director": "ib",
  "private equity analyst": "pe", "private equity associate": "pe", "private equity senior associate": "pe", "private equity vice president": "pe",
  "private equity principal": "pe", "private equity partner": "pe", "growth equity associate": "pe",
  "hedge fund analyst": "hf", "quantitative trader": "hf", "quantitative researcher": "hf", "trader": "hf", "sales & trading analyst": "hf", "portfolio manager": "hf",
  "venture capital analyst": "vc", "venture capital associate": "vc", "venture capital partner": "vc",
  "asset management analyst": "am", "equity research associate": "am", "investment analyst": "am", "research analyst": "am",
  "wealth management analyst": "am", "family office analyst": "am", "financial advisor": "am",
  "credit analyst": "credit", "credit investment analyst": "credit", "commercial banking analyst": "credit",
  "actuarial analyst": "insurance", "actuary": "insurance", "underwriter": "insurance", "risk analyst": "insurance",
  "real estate analyst": "re", "real estate associate": "re", "real estate asset manager": "re",
  "real estate development associate": "redev", "real estate development manager": "redev",
  "real estate agent": "rebroker", "real estate broker": "rebroker", "leasing associate": "rebroker", "appraiser": "rebroker", "property manager": "rebroker",
  "consulting business analyst": "consulting", "management consultant": "consulting", "engagement manager": "consulting", "consulting partner": "consulting",
  "healthcare consultant": "consulting", "technology consultant": "consulting",
  "economic consulting analyst": "econ", "economic consulting associate": "econ", "economic consultant": "econ", "economist": "econ",
  "audit associate": "accounting", "audit senior": "accounting", "tax associate": "accounting", "staff accountant": "accounting",
  "senior accountant": "accounting", "forensic accountant": "accounting",
  "transaction advisory associate": "advisory", "valuation analyst": "advisory", "restructuring advisory associate": "advisory",
  "corporate development associate": "corpfin", "corporate finance manager": "corpfin", "fp&a analyst": "corpfin", "strategy & operations associate": "corpfin",
  "strategy & operations lead": "corpfin", "chief of staff": "corpfin", "project manager": "corpfin", "chief financial officer": "corpfin",
  "chief operating officer": "corpfin", "rotational program associate": "corpfin",
  "marketing associate": "marketing", "brand manager": "marketing", "assistant brand manager": "marketing",
  "sales associate": "sales", "account executive": "sales", "sales development representative": "sales", "business development associate": "sales",
  "solutions engineer": "sales", "pharmaceutical sales representative": "sales",
  "supply chain analyst": "ops", "operations analyst": "ops",
  "human resources associate": "people", "recruiter": "people",
  "software engineer": "tech", "senior software engineer": "tech", "machine learning engineer": "tech", "data engineer": "tech",
  "security engineer": "tech", "engineering manager": "tech", "chief technology officer": "tech",
  "product manager": "product", "associate product manager": "product", "product designer": "product", "ux researcher": "product",
  "data scientist": "data", "data analyst": "data",
  "founder": "startups", "startup operator": "startups", "chief executive officer": "startups",
  "resident physician": "physicians", "physician": "physicians", "surgeon": "physicians",
  "registered nurse": "clinical", "nurse practitioner": "clinical", "physician assistant": "clinical", "dentist": "clinical",
  "pharmacist": "clinical", "physical therapist": "clinical", "emergency medical technician": "clinical", "medical scribe": "clinical",
  "clinical research coordinator": "healthadmin", "public health analyst": "healthadmin", "epidemiologist": "healthadmin", "healthcare administrator": "healthadmin",
  "biotech research associate": "biotech",
  "associate attorney": "law", "law clerk": "law", "public interest attorney": "law", "prosecutor": "law", "in-house counsel": "law",
  "paralegal": "legalsupport", "compliance analyst": "legalsupport",
  "policy analyst": "policy", "legislative aide": "policy", "foreign service officer": "policy", "budget analyst": "policy", "campaign staffer": "policy",
  "intelligence analyst": "security", "military officer": "security",
  "program associate": "nonprofit", "fundraising associate": "nonprofit", "community organizer": "nonprofit",
  "research assistant": "research", "economic research assistant": "research", "research scientist": "research", "postdoctoral researcher": "research",
  "assistant professor": "research", "professor": "research", "lab technician": "research",
  "teacher": "teaching", "tutor": "teaching",
  "journalist": "journalism", "editor": "journalism",
  "production assistant": "entertainment", "producer": "entertainment", "talent agency assistant": "entertainment",
  "public relations associate": "comms", "communications associate": "comms", "social media manager": "comms",
  "graphic designer": "design",
  "sports business associate": "sports",
  "mechanical engineer": "engineering", "civil engineer": "engineering", "electrical engineer": "engineering", "chemical engineer": "engineering",
  "aerospace engineer": "engineering", "environmental engineer": "engineering", "industrial engineer": "engineering",
  "architect": "architecture", "architectural designer": "architecture", "urban planner": "architecture",
  "energy analyst": "energy", "sustainability analyst": "energy",
  "mba student": "grad", "jd student": "grad", "md student": "grad", "phd student": "grad", "masters student": "grad", "dds student": "grad",
};

const SECTOR_OF_TYPE: Partial<Record<OrgType, Sector>> = {
  bank: "finance", asset_mgmt: "finance", pe: "finance", hf: "finance", vc: "finance", insurance: "finance",
  real_estate: "realestate",
  consulting: "consulting", econ: "consulting", accounting: "consulting",
  law: "law",
  health: "health", pharma: "health",
  tech: "tech", startup: "tech",
  media: "media",
  engineering: "industry", energy: "industry",
  corp: "corporate",
  gov: "public", nonprofit: "public",
  school: "school",
};

/** Every role family has a field, so the rollup never silently drops one (checked in tests). */
export const familiesWithField = () => Object.keys(FIELD_OF_FAMILY);
/** The sector a role family or employer type belongs to, for grouping career paths by industry. */
export function sectorOf(family: string, orgType?: string): { id: Sector; name: string } | null {
  const field = FIELD_OF_FAMILY[family.toLowerCase()];
  const id = field ? FIELDS[field].sector : orgType ? SECTOR_OF_TYPE[orgType as OrgType] : undefined;
  return id ? { id, name: SECTORS[id].name } : null;
}
export const SECTOR_ORDER: Sector[] = ["finance", "realestate", "consulting", "corporate", "tech", "health", "law", "public", "research", "media", "industry", "school"];
export const sectorName = (id: Sector) => SECTORS[id].name;
export type { Sector };

/** Broader groups for a role at a kind of employer, nearest first. Keys are "field:…", "type:…", "sector:…". */
export function roleLadder(family: string, orgType: string): string[] {
  const field = FIELD_OF_FAMILY[family.toLowerCase()];
  if (field) return field === "grad" ? [`field:${field}`] : [`field:${field}`, `sector:${FIELDS[field].sector}`];
  const sector = SECTOR_OF_TYPE[orgType as OrgType];
  return [orgType && orgType !== "*" && orgType !== "other" ? `type:${orgType}` : null, sector ? `sector:${sector}` : null].filter((x): x is string => Boolean(x));
}

/** Broader groups for an employer: its kind ("Banks"), then the sector. */
export function employerLadder(orgType: string): string[] {
  const sector = SECTOR_OF_TYPE[orgType as OrgType];
  return [orgType && orgType !== "other" ? `emptype:${orgType}` : null, sector ? `sector:${sector}` : null].filter((x): x is string => Boolean(x));
}

/** The same ladder for a path-graph node key (`family|orgType|org|group`). */
export function nodeLadder(key: string): string[] {
  const { family, orgType } = parseNode(key);
  if (family === "*") {
    const sector = SECTOR_OF_TYPE[orgType as OrgType];
    return sector ? [`sector:${sector}`] : [];
  }
  return roleLadder(family, orgType);
}

export const isRollupKey = (key: string) => /^(field|type|emptype|sector):/.test(key);

/**
 * A group's label. `sibling` is true when something more specific from the same group is also listed,
 * so the group reads "Other finance" next to "Investment Banking Associate", and plain "Finance" otherwise.
 */
export function rollupLabel(key: string, sibling: boolean): string {
  const [kind, id] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
  if (kind === "field") {
    const f = FIELDS[id as FieldId];
    if (!f) return id;
    return sibling ? `${f.name}, other roles` : f.name;
  }
  if (kind === "sector") {
    const s = SECTORS[id as Sector];
    if (!s) return id;
    return sibling ? s.other : s.name;
  }
  const plural = ORG_TYPE_PLURALS[id as OrgType] ?? id;
  if (kind === "emptype") return sibling ? `Other ${plural.toLowerCase()}` : plural;
  return sibling ? `Other roles at ${plural.toLowerCase()}` : `${plural}, various roles`;
}

/** What the leftover row is called once every nameable group has been taken out. */
export const LEFTOVER_LABEL = "Everything else (each fewer than five people)";

// ---------- Fields for the "where they went" breakdown (D-076) ----------
/**
 * The field a move lands in: the role's field ("field:pe" → "Private equity and growth equity") when the
 * title has one, otherwise the kind of employer ("type:bank" → "Banks") for generic titles like "Analyst".
 */
export function moveField(family: string, orgType: string): { key: string; label: string; sector: Sector | null } {
  const field = FIELD_OF_FAMILY[family.toLowerCase()];
  if (field) return { key: `field:${field}`, label: FIELDS[field].name, sector: FIELDS[field].sector };
  const sector = SECTOR_OF_TYPE[orgType as OrgType] ?? null;
  if (orgType && orgType !== "other" && orgType !== "*") return { key: `type:${orgType}`, label: ORG_TYPE_PLURALS[orgType as OrgType] ?? orgType, sector };
  return { key: "other", label: "Other roles", sector };
}
/** Label and sector for a field key made by moveField. */
export function fieldInfo(key: string): { label: string; sector: Sector | null } {
  const [kind, id] = key.split(":");
  if (kind === "field" && id in FIELDS) return { label: FIELDS[id as FieldId].name, sector: FIELDS[id as FieldId].sector };
  if (kind === "type") return { label: ORG_TYPE_PLURALS[id as OrgType] ?? id, sector: SECTOR_OF_TYPE[id as OrgType] ?? null };
  return { label: "Other roles", sector: null };
}
/** "Other finance": fields too small to list on their own, counted together within their sector. */
export const sectorOtherLabel = (id: Sector) => SECTORS[id].other;
