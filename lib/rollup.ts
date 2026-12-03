// Named groups for less common destinations (D-062). A destination with fewer than five verified people
// can't be shown on its own, but it can be counted inside a broader group that does reach five:
//   exact role ("Hedge Fund Analyst · Hedge fund")  →  field ("Hedge funds & trading")  →  sector ("Finance")
// so a reader sees the 3rd, 4th and 5th places people went instead of one "other" bucket. Every group shown
// still has five verified people or more (lib/privacy.ts applies the rule; this file only names the groups).
import { parseNode } from "./nodes";
import { ORG_TYPE_PLURALS, type OrgType } from "./taxonomy";

type Sector = "finance" | "business" | "tech" | "school" | "public";
const SECTORS: Record<Sector, { name: string; other: string }> = {
  finance: { name: "Finance", other: "Other finance" },
  business: { name: "Consulting, corporate and advisory", other: "Other consulting, corporate and advisory roles" },
  tech: { name: "Tech and startups", other: "Other tech and startup roles" },
  school: { name: "Graduate school", other: "Other graduate study" },
  public: { name: "Law, medicine, research and public service", other: "Other law, medicine, research and public service" },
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
  re: F("Real estate", "finance"),
  consulting: F("Consulting", "business"),
  advisory: F("Accounting, valuation and advisory", "business"),
  corpfin: F("Corporate finance and strategy", "business"),
  sales: F("Sales and marketing", "business"),
  tech: F("Tech and product", "tech"),
  startups: F("Startups", "tech"),
  grad: F("Graduate school", "school"),
  law: F("Law", "public"),
  med: F("Medicine", "public"),
  research: F("Research", "public"),
  public: F("Government, policy and teaching", "public"),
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
  "wealth management analyst": "am", "family office analyst": "am",
  "credit analyst": "credit", "credit investment analyst": "credit", "commercial banking analyst": "credit",
  "real estate analyst": "re", "real estate associate": "re",
  "consulting business analyst": "consulting", "management consultant": "consulting", "engagement manager": "consulting", "consulting partner": "consulting",
  "audit associate": "advisory", "transaction advisory associate": "advisory", "valuation analyst": "advisory", "actuarial analyst": "advisory",
  "corporate development associate": "corpfin", "corporate finance manager": "corpfin", "fp&a analyst": "corpfin", "strategy & operations associate": "corpfin",
  "strategy & operations lead": "corpfin", "chief of staff": "corpfin", "project manager": "corpfin", "chief financial officer": "corpfin", "chief operating officer": "corpfin",
  "sales associate": "sales", "marketing associate": "sales",
  "software engineer": "tech", "senior software engineer": "tech", "product manager": "tech", "associate product manager": "tech",
  "data scientist": "tech", "data analyst": "tech", "chief technology officer": "tech",
  "founder": "startups", "startup operator": "startups", "chief executive officer": "startups",
  "mba student": "grad", "jd student": "grad", "md student": "grad", "phd student": "grad", "masters student": "grad",
  "associate attorney": "law", "paralegal": "law",
  "resident physician": "med",
  "research assistant": "research",
  "policy analyst": "public", "teacher": "public",
};

const SECTOR_OF_TYPE: Partial<Record<OrgType, Sector>> = {
  bank: "finance", pe: "finance", hf: "finance", vc: "finance",
  consulting: "business", corp: "business",
  startup: "tech",
  school: "school",
  gov: "public", nonprofit: "public",
};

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
