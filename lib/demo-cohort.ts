// The demo cohort (D-074): made-up students at 50 top U.S. universities across 20 common career paths,
// so every feature can be tried at full size. Each person recruits for a path and gets in (Plan A) or
// doesn't and starts somewhere else (Plan B); after that, every job ends in a decision that depends on
// whether they liked it: a promotion, the field's usual next step, a switch, another try at Plan A, or a
// recruiting attempt for a competitive seat that can also fail. So a career reads like "tried banking in
// 2021, didn't get it, did transaction advisory, got into banking a year later, didn't like it, moved to
// corporate development, liked it". Who recruits for what is modeled on published first-destination data
// (Harvard Crimson senior surveys, Illini Success, AAMC); the moves after that on BLS, LinkedIn, Deloitte,
// HBS, AAMC, LSAC, NSF and Teach For America data (sources below and in DECISIONS.md D-074). No real
// person or profile is copied. Rows are flagged is_synthetic, use a reserved email domain (*.invalid),
// count only while demo mode is on (lib/settings.ts), never in the milestones, and come out with one
// delete. Deterministic: the same school and seed always give the same people.
import { like, sql, inArray } from "drizzle-orm";
import * as t from "../db/schema";
import firmsFile from "../db/seed/firms.json";
import taxonomyFile from "../db/seed/taxonomy.json";
import { type Db, rowsOf } from "./db";
import { slugify } from "./slug";
import { GPA_BANDS, INTERESTS } from "./taxonomy";

export const DEMO_EMAIL_DOMAIN = "demo.aheadways.invalid";
export const DEMO_PER_SCHOOL = 500;

type Kind = "elite" | "tech" | "public";
type Tier = 1 | 2 | 3; // how strongly firms recruit there (target, semi-target, other), for Plan A odds
type DemoSchool = { slugs: string[]; name: string; kind: Kind; tier: Tier; city: string; boost?: Record<string, number> };

/** U.S. News 2026 national universities, top 50. `slugs`: directory entries to try, in order. */
export const DEMO_SCHOOLS: DemoSchool[] = [
  { name: "MIT", slugs: ["massachusetts-institute-of-technology"], kind: "tech", tier: 1, city: "Boston", boost: { "quant-trading": 1.5, phd: 1.3 } },
  { name: "Princeton", slugs: ["princeton-university"], kind: "elite", tier: 1, city: "New York", boost: { "public-policy-government": 1.3, phd: 1.2 } },
  { name: "Harvard", slugs: ["harvard-university"], kind: "elite", tier: 1, city: "Boston", boost: { "management-consulting": 1.2, "law-school": 1.2 } },
  { name: "Stanford", slugs: ["stanford-university"], kind: "tech", tier: 1, city: "San Francisco", boost: { "product-management": 1.4, "big-tech-swe": 1.1 } },
  { name: "Yale", slugs: ["yale-university"], kind: "elite", tier: 1, city: "New York", boost: { "law-school": 1.4, "public-policy-government": 1.2 } },
  { name: "UChicago", slugs: ["university-of-chicago"], kind: "elite", tier: 1, city: "Chicago", boost: { "economic-consulting": 1.6, "investment-banking": 1.2, phd: 1.2 } },
  { name: "Duke", slugs: ["duke-university"], kind: "elite", tier: 1, city: "Charlotte", boost: { "med-school": 1.2, "management-consulting": 1.1 } },
  { name: "Johns Hopkins", slugs: ["johns-hopkins-university"], kind: "elite", tier: 1, city: "Washington, DC", boost: { "med-school": 2, phd: 1.3 } },
  { name: "Northwestern", slugs: ["northwestern-university"], kind: "elite", tier: 1, city: "Chicago", boost: { "management-consulting": 1.3 } },
  { name: "Penn", slugs: ["university-of-pennsylvania"], kind: "elite", tier: 1, city: "Philadelphia", boost: { "investment-banking": 1.5, "management-consulting": 1.2 } },
  { name: "Caltech", slugs: ["california-institute-of-technology"], kind: "tech", tier: 1, city: "Los Angeles", boost: { phd: 2, "quant-trading": 1.3 } },
  { name: "Cornell", slugs: ["cornell-university"], kind: "elite", tier: 1, city: "New York", boost: { "mechanical-aerospace-engineering": 1.2 } },
  { name: "Brown", slugs: ["brown-university"], kind: "elite", tier: 1, city: "Boston", boost: { "nonprofit-social-impact": 1.3, "med-school": 1.2 } },
  { name: "Dartmouth", slugs: ["dartmouth-college"], kind: "elite", tier: 1, city: "Boston", boost: { "investment-banking": 1.3, "management-consulting": 1.3 } },
  { name: "Columbia", slugs: ["columbia-university"], kind: "elite", tier: 1, city: "New York", boost: { "investment-banking": 1.3 } },
  { name: "UC Berkeley", slugs: ["university-of-california-berkeley"], kind: "tech", tier: 2, city: "San Francisco", boost: { phd: 1.2 } },
  { name: "Rice", slugs: ["rice-university"], kind: "elite", tier: 1, city: "Houston", boost: { "mechanical-aerospace-engineering": 1.3 } },
  { name: "UCLA", slugs: ["university-of-california-los-angeles"], kind: "public", tier: 2, city: "Los Angeles" },
  { name: "Vanderbilt", slugs: ["vanderbilt-university"], kind: "elite", tier: 1, city: "Nashville", boost: { "med-school": 1.2 } },
  { name: "Carnegie Mellon", slugs: ["carnegie-mellon-university"], kind: "tech", tier: 1, city: "New York", boost: { "big-tech-swe": 1.3 } },
  { name: "Michigan", slugs: ["university-of-michigan"], kind: "public", tier: 2, city: "Chicago", boost: { "management-consulting": 1.1 } },
  { name: "Notre Dame", slugs: ["university-of-notre-dame"], kind: "elite", tier: 2, city: "Chicago", boost: { "accounting-audit": 1.4 } },
  { name: "WashU", slugs: ["washington-university-saint-louis", "washington-university-in-st-louis"], kind: "elite", tier: 2, city: "Chicago" },
  { name: "Emory", slugs: ["emory-university"], kind: "elite", tier: 2, city: "Atlanta", boost: { "med-school": 1.3 } },
  { name: "Georgetown", slugs: ["georgetown-university"], kind: "elite", tier: 2, city: "Washington, DC", boost: { "public-policy-government": 2.2, "law-school": 1.5 } },
  { name: "UVA", slugs: ["university-of-virginia-charlottesville", "university-of-virginia"], kind: "public", tier: 2, city: "Washington, DC", boost: { "investment-banking": 1.2, "management-consulting": 1.2 } },
  { name: "UNC", slugs: ["university-of-north-carolina-at-chapel-hill"], kind: "public", tier: 2, city: "Charlotte", boost: { "investment-banking": 1.1 } },
  { name: "USC", slugs: ["university-of-southern-california"], kind: "elite", tier: 2, city: "Los Angeles" },
  { name: "UC San Diego", slugs: ["university-of-california-san-diego"], kind: "public", tier: 3, city: "Los Angeles" },
  { name: "NYU", slugs: ["new-york-university"], kind: "elite", tier: 2, city: "New York", boost: { "investment-banking": 1.4, "sales-trading": 1.4 } },
  { name: "Florida", slugs: ["university-of-florida"], kind: "public", tier: 3, city: "Miami", boost: { "accounting-audit": 1.2 } },
  { name: "UT Austin", slugs: ["university-of-texas-at-austin"], kind: "public", tier: 2, city: "Austin", boost: { "accounting-audit": 1.3, "tech-sales": 1.2 } },
  { name: "Georgia Tech", slugs: ["georgia-institute-of-technology"], kind: "tech", tier: 2, city: "Atlanta", boost: { "mechanical-aerospace-engineering": 1.5 } },
  { name: "UC Davis", slugs: ["university-of-california-davis"], kind: "public", tier: 3, city: "San Francisco" },
  { name: "UC Irvine", slugs: ["university-of-california-irvine"], kind: "public", tier: 3, city: "Los Angeles" },
  { name: "UIUC", slugs: ["university-of-illinois-urbana-champaign"], kind: "tech", tier: 2, city: "Chicago", boost: { "accounting-audit": 1.2 } },
  { name: "Boston College", slugs: ["boston-college"], kind: "elite", tier: 2, city: "Boston", boost: { "investment-banking": 1.2, "accounting-audit": 1.3 } },
  { name: "Tufts", slugs: ["tufts-university"], kind: "elite", tier: 2, city: "Boston", boost: { "nonprofit-social-impact": 1.2, "public-policy-government": 1.2 } },
  { name: "UC Santa Barbara", slugs: ["university-of-california-santa-barbara"], kind: "public", tier: 3, city: "Los Angeles" },
  { name: "Wisconsin", slugs: ["university-of-wisconsin-madison"], kind: "public", tier: 3, city: "Minneapolis", boost: { "corporate-finance": 1.2 } },
  { name: "Boston University", slugs: ["boston-university"], kind: "elite", tier: 2, city: "Boston" },
  { name: "Ohio State", slugs: ["ohio-state-university-columbus", "ohio-state-university"], kind: "public", tier: 3, city: "Chicago", boost: { "accounting-audit": 1.2, "corporate-finance": 1.2 } },
  { name: "Rutgers", slugs: ["rutgers-university"], kind: "public", tier: 3, city: "New York" },
  { name: "Maryland", slugs: ["university-of-maryland-college-park"], kind: "public", tier: 3, city: "Washington, DC", boost: { "public-policy-government": 1.3 } },
  { name: "Rochester", slugs: ["university-of-rochester"], kind: "elite", tier: 3, city: "New York" },
  { name: "Purdue", slugs: ["purdue-university"], kind: "tech", tier: 3, city: "Chicago", boost: { "mechanical-aerospace-engineering": 1.8 } },
  { name: "Georgia", slugs: ["university-of-georgia"], kind: "public", tier: 3, city: "Atlanta" },
  { name: "Washington", slugs: ["university-of-washington"], kind: "tech", tier: 2, city: "Seattle", boost: { "big-tech-swe": 1.3 } },
  { name: "Wake Forest", slugs: ["wake-forest-university"], kind: "elite", tier: 3, city: "Charlotte", boost: { "investment-banking": 1.2 } },
  { name: "Northeastern", slugs: ["northeastern-university-us", "northeastern-university"], kind: "public", tier: 2, city: "Boston" },
];

type Pick = [role: string, org: string, weight: number]; // org: a slug, "same" (current employer) or "@pool"
type Band = (typeof t.positions.$inferInsert)["compBand"];
type DemoPath = {
  track: string;
  share: Record<Kind, number>; // share of students recruiting for it, by kind of school
  majors: [string, number][];
  interests: string[];
  success: [number, number, number]; // Plan A odds by school tier, before GPA
  offer: { role: string; orgs: string[]; groups: string[] };
  noOffer: Pick[]; // Plan B first jobs
  season: number[]; // months offers land
  from: string; // the track some of them first set out for (decision graph)
  retry: [rate: number, odds: [number, number, number]]; // missed Plan A: how many try again after their first job, and their odds
  gap?: [share: number, years: [number, number]]; // work first, then apply (the Plan B list doubles as the gap jobs)
  cities: [string, number][];
};

export const DEMO_PATHS: DemoPath[] = [
  {
    track: "investment-banking", share: { elite: 0.13, tech: 0.05, public: 0.07 }, majors: [["45", 0.45], ["52", 0.35], ["27", 0.1], ["14", 0.1]], interests: ["deals", "markets", "investing", "strategy"], success: [0.55, 0.42, 0.3],
    offer: { role: "investment-banking-analyst", orgs: ["goldman-sachs", "morgan-stanley", "jpmorgan", "evercore", "centerview-partners", "lazard", "pjt-partners", "moelis", "bank-of-america", "citi", "jefferies", "houlihan-lokey", "william-blair", "harris-williams"], groups: ["m-and-a", "technology", "healthcare", "industrials", "leveraged-finance", "restructuring"] },
    noOffer: [["transaction-advisory-associate", "deloitte", 0.12], ["transaction-advisory-associate", "pwc", 0.1], ["transaction-advisory-associate", "ey", 0.08], ["valuation-analyst", "houlihan-lokey", 0.08], ["commercial-banking-analyst", "jpmorgan", 0.08], ["commercial-banking-analyst", "wells-fargo", 0.06], ["fpa-analyst", "company-unlisted", 0.14], ["consulting-business-analyst", "consulting-unlisted", 0.1], ["sales-and-trading-analyst", "bank-of-america", 0.06], ["credit-analyst", "bank-unlisted", 0.1], ["financial-analyst", "company-unlisted", 0.08]],
    season: [1, 2, 3, 4], from: "law-school", retry: [0.45, [0.45, 0.38, 0.3]],
    cities: [["New York", 0.65], ["San Francisco", 0.1], ["Chicago", 0.08], ["Boston", 0.04], ["Houston", 0.04], ["Charlotte", 0.04], ["Los Angeles", 0.05]],
  },
  {
    track: "management-consulting", share: { elite: 0.12, tech: 0.07, public: 0.08 }, majors: [["45", 0.35], ["52", 0.25], ["14", 0.15], ["26", 0.1], ["27", 0.15]], interests: ["strategy", "operations", "healthcare", "impact"], success: [0.4, 0.3, 0.2],
    offer: { role: "consulting-business-analyst", orgs: ["mckinsey", "bcg", "bain", "oliver-wyman", "lek-consulting", "kearney"], groups: ["strategy", "operations", "healthcare", "financial-services", "digital-and-technology"] },
    noOffer: [["consulting-business-analyst", "monitor-deloitte", 0.14], ["technology-consultant", "accenture", 0.1], ["consulting-business-analyst", "guidehouse", 0.07], ["consulting-business-analyst", "huron-consulting", 0.06], ["consulting-business-analyst", "booz-allen-hamilton", 0.06], ["consulting-business-analyst", "zs-associates", 0.07], ["strategy-and-operations", "company-unlisted", 0.16], ["operations-analyst", "company-unlisted", 0.08], ["business-development-associate", "startup-unlisted", 0.07], ["consulting-business-analyst", "consulting-unlisted", 0.1], ["healthcare-consultant", "clearview-healthcare-partners", 0.05], ["economic-consulting-analyst", "analysis-group", 0.04]],
    season: [8, 9, 10], from: "investment-banking", retry: [0.35, [0.3, 0.25, 0.2]],
    cities: [["New York", 0.35], ["Boston", 0.15], ["Chicago", 0.12], ["San Francisco", 0.12], ["Washington, DC", 0.08], ["Los Angeles", 0.06], ["Atlanta", 0.04], ["Dallas", 0.04], ["Houston", 0.04]],
  },
  {
    track: "big-tech-swe", share: { elite: 0.1, tech: 0.25, public: 0.13 }, majors: [["11", 0.75], ["14", 0.12], ["27", 0.08], ["40", 0.05]], interests: ["technology", "engineering", "product", "data", "entrepreneurship"], success: [0.55, 0.45, 0.35],
    offer: { role: "software-engineer", orgs: ["google", "meta", "apple", "amazon", "microsoft", "nvidia", "netflix"], groups: ["software-engineering"] },
    noOffer: [["software-engineer", "tech-unlisted", 0.3], ["software-engineer", "startup-unlisted", 0.25], ["masters-student", "masters-program", 0.15], ["data-engineer", "company-unlisted", 0.1], ["solutions-engineer", "salesforce", 0.05], ["software-engineer", "bank-unlisted", 0.1], ["technology-consultant", "accenture", 0.05]],
    season: [8, 9, 10, 11], from: "quant-trading", retry: [0.55, [0.55, 0.5, 0.45]],
    cities: [["San Francisco", 0.3], ["San Jose", 0.15], ["Seattle", 0.2], ["New York", 0.15], ["Los Angeles", 0.05], ["Austin", 0.05], ["Boston", 0.05], ["Remote", 0.05]],
  },
  {
    track: "product-management", share: { elite: 0.04, tech: 0.06, public: 0.03 }, majors: [["11", 0.4], ["52", 0.2], ["45", 0.15], ["14", 0.15], ["42", 0.1]], interests: ["product", "technology", "strategy", "data"], success: [0.3, 0.22, 0.15],
    offer: { role: "associate-product-manager", orgs: ["google", "meta", "microsoft", "salesforce", "uber", "airbnb", "linkedin"], groups: ["product-management"] },
    noOffer: [["strategy-and-operations", "tech-unlisted", 0.2], ["business-development-associate", "startup-unlisted", 0.1], ["data-analyst", "tech-unlisted", 0.15], ["technology-consultant", "accenture", 0.1], ["software-engineer", "tech-unlisted", 0.15], ["associate-product-manager", "startup-unlisted", 0.2], ["consulting-business-analyst", "consulting-unlisted", 0.1]],
    season: [9, 10, 11], from: "big-tech-swe", retry: [0.45, [0.4, 0.35, 0.3]],
    cities: [["San Francisco", 0.35], ["San Jose", 0.15], ["Seattle", 0.15], ["New York", 0.25], ["Los Angeles", 0.05], ["Austin", 0.05]],
  },
  {
    track: "data-science", share: { elite: 0.04, tech: 0.07, public: 0.05 }, majors: [["11", 0.35], ["27", 0.35], ["45", 0.15], ["14", 0.1], ["40", 0.05]], interests: ["data", "technology", "research", "product"], success: [0.45, 0.38, 0.3],
    offer: { role: "data-scientist", orgs: ["meta", "airbnb", "uber", "spotify", "netflix", "google", "linkedin"], groups: ["data-science"] },
    noOffer: [["data-analyst", "company-unlisted", 0.3], ["data-analyst", "tech-unlisted", 0.2], ["masters-student", "masters-program", 0.2], ["actuarial-analyst", "insurance-unlisted", 0.08], ["research-assistant", "econ-unlisted", 0.07], ["risk-analyst", "bank-unlisted", 0.08], ["consulting-business-analyst", "consulting-unlisted", 0.07]],
    season: [9, 10, 11], from: "phd", retry: [0.5, [0.55, 0.5, 0.45]],
    cities: [["San Francisco", 0.3], ["New York", 0.25], ["Seattle", 0.15], ["San Jose", 0.1], ["Boston", 0.08], ["Chicago", 0.05], ["Remote", 0.07]],
  },
  {
    track: "quant-trading", share: { elite: 0.04, tech: 0.08, public: 0.01 }, majors: [["27", 0.45], ["11", 0.3], ["40", 0.15], ["45", 0.1]], interests: ["markets", "data", "research", "technology"], success: [0.3, 0.2, 0.12],
    offer: { role: "quantitative-trader", orgs: ["jane-street", "citadel-securities", "hudson-river-trading", "optiver", "susquehanna-international-group", "jump-trading", "imc-trading", "drw", "five-rings"], groups: ["trading"] },
    noOffer: [["sales-and-trading-analyst", "goldman-sachs", 0.15], ["sales-and-trading-analyst", "jpmorgan", 0.1], ["software-engineer", "tech-unlisted", 0.2], ["data-scientist", "tech-unlisted", 0.15], ["quantitative-researcher", "investment-firm-unlisted", 0.1], ["phd-student", "phd-program", 0.15], ["actuarial-analyst", "insurance-unlisted", 0.05], ["risk-analyst", "bank-unlisted", 0.1]],
    season: [8, 9, 10], from: "big-tech-swe", retry: [0.35, [0.3, 0.25, 0.2]],
    cities: [["New York", 0.55], ["Chicago", 0.3], ["Stamford / Greenwich", 0.05], ["San Francisco", 0.05], ["Philadelphia", 0.05]],
  },
  {
    track: "sales-trading", share: { elite: 0.03, tech: 0.02, public: 0.02 }, majors: [["45", 0.4], ["52", 0.3], ["27", 0.2], ["14", 0.1]], interests: ["markets", "investing", "deals"], success: [0.45, 0.36, 0.28],
    offer: { role: "sales-and-trading-analyst", orgs: ["goldman-sachs", "morgan-stanley", "jpmorgan", "citi", "bank-of-america", "barclays", "ubs", "deutsche-bank"], groups: [] },
    noOffer: [["commercial-banking-analyst", "bank-unlisted", 0.15], ["wealth-management-analyst", "morgan-stanley", 0.15], ["wealth-management-analyst", "ubs", 0.08], ["financial-analyst", "company-unlisted", 0.15], ["risk-analyst", "bank-unlisted", 0.12], ["asset-management-analyst", "investment-firm-unlisted", 0.1], ["operations-analyst", "bank-unlisted", 0.1], ["credit-analyst", "bank-unlisted", 0.1]],
    season: [1, 2, 3], from: "investment-banking", retry: [0.3, [0.35, 0.3, 0.25]],
    cities: [["New York", 0.75], ["Chicago", 0.08], ["London", 0.05], ["Stamford / Greenwich", 0.05], ["San Francisco", 0.04], ["Houston", 0.03]],
  },
  {
    track: "asset-management", share: { elite: 0.03, tech: 0.01, public: 0.02 }, majors: [["45", 0.4], ["52", 0.35], ["27", 0.15], ["54", 0.1]], interests: ["investing", "markets", "research"], success: [0.45, 0.36, 0.28],
    offer: { role: "asset-management-analyst", orgs: ["blackrock", "fidelity-investments", "wellington-management", "pimco"], groups: [] },
    noOffer: [["wealth-management-analyst", "morgan-stanley", 0.12], ["wealth-management-analyst", "ubs", 0.08], ["equity-research-associate", "bank-unlisted", 0.15], ["financial-analyst", "company-unlisted", 0.15], ["risk-analyst", "investment-firm-unlisted", 0.1], ["operations-analyst", "investment-firm-unlisted", 0.1], ["actuarial-analyst", "insurance-unlisted", 0.05], ["fpa-analyst", "company-unlisted", 0.1], ["credit-analyst", "bank-unlisted", 0.1]],
    season: [9, 10, 11], from: "investment-banking", retry: [0.35, [0.45, 0.4, 0.35]],
    cities: [["Boston", 0.3], ["New York", 0.35], ["Los Angeles", 0.1], ["San Francisco", 0.08], ["Chicago", 0.07], ["Philadelphia", 0.05], ["Stamford / Greenwich", 0.05]],
  },
  {
    track: "corporate-finance", share: { elite: 0.03, tech: 0.03, public: 0.08 }, majors: [["52", 0.55], ["45", 0.25], ["27", 0.1], ["14", 0.1]], interests: ["strategy", "operations", "investing"], success: [0.62, 0.56, 0.5],
    offer: { role: "fpa-analyst", orgs: ["amazon", "microsoft", "apple", "google", "procter-gamble", "pepsico", "ge-aerospace", "general-motors", "ford", "nike"], groups: ["finance"] },
    noOffer: [["financial-analyst", "company-unlisted", 0.3], ["staff-accountant", "accounting-unlisted", 0.15], ["commercial-banking-analyst", "bank-unlisted", 0.12], ["rotational-program-associate", "company-unlisted", 0.15], ["operations-analyst", "company-unlisted", 0.13], ["audit-associate", "deloitte", 0.08], ["sales-associate", "company-unlisted", 0.07]],
    season: [9, 10, 11], from: "investment-banking", retry: [0.3, [0.6, 0.55, 0.5]],
    cities: [["New York", 0.15], ["Seattle", 0.12], ["San Francisco", 0.1], ["San Jose", 0.08], ["Chicago", 0.1], ["Dallas", 0.08], ["Atlanta", 0.07], ["Charlotte", 0.05], ["Houston", 0.05], ["Minneapolis", 0.05], ["Denver", 0.05], ["Boston", 0.05], ["Los Angeles", 0.05]],
  },
  {
    track: "economic-consulting", share: { elite: 0.03, tech: 0.01, public: 0.02 }, majors: [["45", 0.6], ["27", 0.2], ["38", 0.05], ["54", 0.05], ["52", 0.1]], interests: ["research", "data", "law", "strategy"], success: [0.45, 0.35, 0.25],
    offer: { role: "economic-consulting-analyst", orgs: ["analysis-group", "cornerstone-research", "charles-river-associates"], groups: [] },
    noOffer: [["research-assistant", "econ-unlisted", 0.2], ["economic-research-assistant", "federal-reserve", 0.15], ["data-analyst", "company-unlisted", 0.2], ["consulting-business-analyst", "consulting-unlisted", 0.15], ["policy-analyst", "gov-unlisted", 0.1], ["paralegal", "law-firm-unlisted", 0.1], ["masters-student", "masters-program", 0.1]],
    season: [9, 10, 11], from: "management-consulting", retry: [0.3, [0.45, 0.4, 0.35]],
    cities: [["Boston", 0.3], ["New York", 0.2], ["Washington, DC", 0.2], ["San Francisco", 0.1], ["Chicago", 0.1], ["Los Angeles", 0.1]],
  },
  {
    track: "accounting-audit", share: { elite: 0.01, tech: 0.01, public: 0.07 }, majors: [["52", 0.8], ["45", 0.1], ["27", 0.1]], interests: ["operations", "investing"], success: [0.7, 0.66, 0.62],
    offer: { role: "audit-associate", orgs: ["deloitte", "pwc", "ey", "kpmg"], groups: ["audit"] },
    noOffer: [["staff-accountant", "accounting-unlisted", 0.35], ["staff-accountant", "company-unlisted", 0.25], ["tax-associate", "accounting-unlisted", 0.15], ["financial-analyst", "company-unlisted", 0.15], ["masters-student", "masters-program", 0.1]],
    season: [8, 9, 10], from: "investment-banking", retry: [0.3, [0.6, 0.55, 0.5]],
    cities: [["New York", 0.2], ["Chicago", 0.12], ["Dallas", 0.08], ["Houston", 0.06], ["Atlanta", 0.07], ["Boston", 0.07], ["Los Angeles", 0.08], ["San Francisco", 0.06], ["Philadelphia", 0.05], ["Washington, DC", 0.05], ["Charlotte", 0.05], ["Minneapolis", 0.05], ["Denver", 0.06]],
  },
  {
    track: "tech-sales", share: { elite: 0.02, tech: 0.02, public: 0.05 }, majors: [["52", 0.4], ["09", 0.15], ["45", 0.2], ["42", 0.15], ["23", 0.1]], interests: ["technology", "entrepreneurship", "media"], success: [0.62, 0.58, 0.54],
    offer: { role: "sales-development-representative", orgs: ["salesforce", "oracle", "microsoft", "snowflake", "linkedin", "adobe", "databricks"], groups: ["sales"] },
    noOffer: [["sales-associate", "company-unlisted", 0.3], ["business-development-associate", "startup-unlisted", 0.25], ["marketing-associate", "company-unlisted", 0.15], ["recruiter", "company-unlisted", 0.1], ["sales-development-representative", "startup-unlisted", 0.2]],
    season: [9, 10, 11], from: "management-consulting", retry: [0.3, [0.6, 0.55, 0.5]],
    cities: [["San Francisco", 0.25], ["New York", 0.2], ["Austin", 0.1], ["Chicago", 0.1], ["Seattle", 0.08], ["Boston", 0.07], ["Denver", 0.07], ["Atlanta", 0.05], ["Dallas", 0.05], ["Remote", 0.03]],
  },
  {
    track: "brand-management", share: { elite: 0.02, tech: 0.01, public: 0.05 }, majors: [["52", 0.5], ["09", 0.15], ["45", 0.15], ["42", 0.1], ["23", 0.1]], interests: ["media", "strategy", "operations"], success: [0.5, 0.42, 0.35],
    offer: { role: "assistant-brand-manager", orgs: ["procter-gamble", "pepsico", "unilever", "general-mills", "nike"], groups: [] },
    noOffer: [["marketing-associate", "company-unlisted", 0.35], ["marketing-associate", "media-unlisted", 0.15], ["sales-associate", "company-unlisted", 0.15], ["public-relations-associate", "media-unlisted", 0.1], ["social-media-manager", "startup-unlisted", 0.1], ["account-executive", "tech-unlisted", 0.15]],
    season: [9, 10, 11], from: "management-consulting", retry: [0.3, [0.45, 0.4, 0.35]],
    cities: [["New York", 0.3], ["Chicago", 0.12], ["Los Angeles", 0.12], ["San Francisco", 0.1], ["Minneapolis", 0.08], ["Atlanta", 0.05], ["Dallas", 0.05], ["Boston", 0.05], ["Seattle", 0.05], ["Remote", 0.08]],
  },
  {
    track: "mechanical-aerospace-engineering", share: { elite: 0.02, tech: 0.12, public: 0.07 }, majors: [["14", 0.85], ["40", 0.1], ["27", 0.05]], interests: ["engineering", "technology", "research"], success: [0.6, 0.55, 0.5],
    offer: { role: "mechanical-engineer", orgs: ["spacex", "boeing", "lockheed-martin", "northrop-grumman", "ge-aerospace", "tesla", "apple"], groups: [] },
    noOffer: [["mechanical-engineer", "engineering-unlisted", 0.35], ["manufacturing-engineer", "company-unlisted", 0.2], ["masters-student", "masters-program", 0.2], ["industrial-engineer", "company-unlisted", 0.1], ["technology-consultant", "accenture", 0.05], ["project-manager", "engineering-unlisted", 0.1]],
    season: [9, 10, 11], from: "big-tech-swe", retry: [0.35, [0.6, 0.55, 0.5]],
    cities: [["Los Angeles", 0.25], ["Seattle", 0.12], ["Houston", 0.1], ["Dallas", 0.08], ["Denver", 0.08], ["Atlanta", 0.05], ["Washington, DC", 0.07], ["Boston", 0.07], ["San Jose", 0.08], ["San Francisco", 0.05], ["Austin", 0.05]],
  },
  {
    track: "med-school", share: { elite: 0.09, tech: 0.04, public: 0.05 }, majors: [["26", 0.55], ["40", 0.15], ["42", 0.15], ["45", 0.1], ["51", 0.05]], interests: ["healthcare", "research", "impact"], success: [0.72, 0.6, 0.48],
    offer: { role: "md-student", orgs: ["medical-school"], groups: [] },
    noOffer: [["research-assistant", "hospital-unlisted", 0.3], ["clinical-research-coordinator", "hospital-unlisted", 0.2], ["medical-scribe", "hospital-unlisted", 0.12], ["masters-student", "masters-program", 0.15], ["consulting-business-analyst", "trinity-life-sciences", 0.05], ["healthcare-consultant", "clearview-healthcare-partners", 0.05], ["public-health-analyst", "gov-unlisted", 0.08], ["emergency-medical-technician", "hospital-unlisted", 0.05]],
    season: [3, 4, 5], from: "phd", retry: [0.7, [0.55, 0.5, 0.45]], gap: [0.73, [1, 3]],
    cities: [["Boston", 0.2], ["New York", 0.2], ["Philadelphia", 0.1], ["Chicago", 0.1], ["San Francisco", 0.08], ["Los Angeles", 0.08], ["Houston", 0.06], ["Nashville", 0.06], ["Atlanta", 0.06], ["Washington, DC", 0.06]],
  },
  {
    track: "law-school", share: { elite: 0.07, tech: 0.02, public: 0.05 }, majors: [["45", 0.4], ["54", 0.2], ["38", 0.15], ["23", 0.15], ["44", 0.1]], interests: ["law", "policy", "research"], success: [0.8, 0.72, 0.65],
    offer: { role: "jd-student", orgs: ["law-school"], groups: [] },
    noOffer: [["paralegal", "law-firm-unlisted", 0.45], ["policy-analyst", "gov-unlisted", 0.15], ["legislative-aide", "gov-unlisted", 0.1], ["compliance-analyst", "bank-unlisted", 0.1], ["program-associate", "nonprofit-unlisted", 0.1], ["masters-student", "masters-program", 0.1]],
    season: [1, 2, 3, 4], from: "public-policy-government", retry: [0.7, [0.75, 0.7, 0.65]], gap: [0.55, [1, 4]],
    cities: [["New York", 0.35], ["Washington, DC", 0.2], ["Chicago", 0.1], ["Los Angeles", 0.1], ["Boston", 0.08], ["San Francisco", 0.08], ["Houston", 0.05], ["Dallas", 0.04]],
  },
  {
    track: "phd", share: { elite: 0.06, tech: 0.1, public: 0.04 }, majors: [["40", 0.25], ["26", 0.2], ["27", 0.15], ["11", 0.1], ["45", 0.15], ["42", 0.1], ["54", 0.05]], interests: ["research", "data", "education"], success: [0.55, 0.45, 0.35],
    offer: { role: "phd-student", orgs: ["phd-program"], groups: [] },
    noOffer: [["research-assistant", "phd-program", 0.3], ["lab-technician", "pharma-unlisted", 0.15], ["masters-student", "masters-program", 0.25], ["data-analyst", "company-unlisted", 0.15], ["research-assistant", "econ-unlisted", 0.1], ["teacher", "nonprofit-unlisted", 0.05]],
    season: [2, 3, 4], from: "med-school", retry: [0.5, [0.6, 0.55, 0.5]], gap: [0.3, [1, 2]],
    cities: [["Boston", 0.25], ["San Francisco", 0.15], ["New York", 0.1], ["Philadelphia", 0.05], ["Chicago", 0.07], ["Los Angeles", 0.07], ["San Jose", 0.06], ["Seattle", 0.05], ["Washington, DC", 0.05], ["Atlanta", 0.05], ["Houston", 0.05], ["Nashville", 0.05]],
  },
  {
    track: "public-policy-government", share: { elite: 0.05, tech: 0.01, public: 0.04 }, majors: [["45", 0.45], ["44", 0.15], ["54", 0.15], ["38", 0.05], ["09", 0.1], ["16", 0.1]], interests: ["policy", "impact", "law", "research"], success: [0.45, 0.4, 0.35],
    offer: { role: "policy-analyst", orgs: ["gov-unlisted", "us-treasury", "world-bank", "imf", "sec"], groups: [] },
    noOffer: [["research-assistant", "econ-unlisted", 0.2], ["program-associate", "nonprofit-unlisted", 0.2], ["legislative-aide", "gov-unlisted", 0.15], ["campaign-staffer", "gov-unlisted", 0.1], ["paralegal", "law-firm-unlisted", 0.1], ["communications-associate", "nonprofit-unlisted", 0.1], ["teacher", "nonprofit-unlisted", 0.05], ["masters-student", "masters-program", 0.1]],
    season: [2, 3, 4, 5], from: "law-school", retry: [0.4, [0.5, 0.45, 0.4]],
    cities: [["Washington, DC", 0.65], ["New York", 0.12], ["Boston", 0.06], ["San Francisco", 0.05], ["Los Angeles", 0.04], ["Chicago", 0.04], ["Atlanta", 0.04]],
  },
  {
    track: "teaching", share: { elite: 0.03, tech: 0.01, public: 0.04 }, majors: [["23", 0.2], ["54", 0.15], ["45", 0.2], ["13", 0.15], ["27", 0.1], ["26", 0.1], ["16", 0.1]], interests: ["education", "impact", "research"], success: [0.75, 0.75, 0.75],
    offer: { role: "teacher", orgs: ["teach-for-america", "nonprofit-unlisted"], groups: [] },
    noOffer: [["tutor", "self-employed", 0.35], ["program-associate", "nonprofit-unlisted", 0.25], ["research-assistant", "phd-program", 0.15], ["teacher", "nonprofit-unlisted", 0.15], ["masters-student", "masters-program", 0.1]],
    season: [3, 4, 5], from: "nonprofit-social-impact", retry: [0.3, [0.8, 0.8, 0.8]],
    cities: [["New York", 0.2], ["Chicago", 0.1], ["Los Angeles", 0.1], ["Houston", 0.08], ["Atlanta", 0.07], ["Washington, DC", 0.1], ["Philadelphia", 0.07], ["Miami", 0.06], ["Denver", 0.05], ["Nashville", 0.05], ["Boston", 0.07], ["Dallas", 0.05]],
  },
  {
    track: "nonprofit-social-impact", share: { elite: 0.04, tech: 0.01, public: 0.03 }, majors: [["45", 0.35], ["44", 0.15], ["42", 0.1], ["54", 0.1], ["23", 0.1], ["05", 0.1], ["26", 0.1]], interests: ["impact", "policy", "education", "healthcare"], success: [0.55, 0.5, 0.45],
    offer: { role: "program-associate", orgs: ["nonprofit-unlisted"], groups: [] },
    noOffer: [["fundraising-associate", "nonprofit-unlisted", 0.25], ["community-organizer", "nonprofit-unlisted", 0.15], ["research-assistant", "econ-unlisted", 0.15], ["teacher", "nonprofit-unlisted", 0.15], ["communications-associate", "company-unlisted", 0.15], ["masters-student", "masters-program", 0.15]],
    season: [3, 4, 5], from: "public-policy-government", retry: [0.3, [0.6, 0.55, 0.5]],
    cities: [["New York", 0.25], ["Washington, DC", 0.25], ["Boston", 0.1], ["San Francisco", 0.1], ["Chicago", 0.08], ["Los Angeles", 0.08], ["Atlanta", 0.05], ["Philadelphia", 0.05], ["Remote", 0.04]],
  },
];

// ---------- Careers after the first job (D-074) ----------
// Every stint ends in a decision that depends on how it went (satisfaction 1 to 5): a promotion, the
// field's usual next step, or a switch elsewhere; people who missed Plan A may try again; moves into
// competitive seats (PE, MBA, medical school…) are recruited for and can fail. Calibration, by source:
//   BLS Employee Tenure 2026: median tenure at ages 25 to 34 is 3.0 years.
//   LinkedIn Economic Graph: 2006–10 graduates averaged 2.85 employers in their first five years.
//   Deloitte Gen Z & Millennial Survey 2025: 21% of Gen Zs and 28% of millennials no longer work in the
//     career they set out for; 31% of Gen Zs plan to leave their employer within two years.
//   Management Consulted MBB Exit Analysis 2025 (1,644 leavers): business consulting 16.6%, PE/VC 5.1%,
//     founders 6.3%; average consulting tenure 2 to 4 years.
//   Banking exit guides (industry estimates): most analysts leave after 2 to 3 years; PE the largest
//     destination; hedge funds 5–15%, corporate development 10–15%.
//   HBS MBA Class of 2027: consulting 19%, PE/VC 16%, tech 13%, financial services 10%; 4.9 years of work.
//     Class of 2025 after the MBA: consulting 22%, technology 21%, 17% started a business.
//   AAMC 2025: 72.7% of matriculants took at least one gap year (50.7% of them worked in another
//     career, 49.5% in research); 12,869 of 54,699 applicants were reapplying.
//   LSAC 2024-25: 35% of applicants were 22 or younger when they first applied.
//   NSF Survey of Earned Doctorates 2024: 39% of definite commitments were postdocs; of jobs, 40% academia,
//     40% industry, 8% government, 7% nonprofits.
//   Teach For America retention study (Donaldson & Johnson 2011): 60.5% kept teaching past two years.
type FieldKey =
  | "ib" | "pe" | "buyside" | "vc" | "consulting" | "corporate" | "tech-eng" | "product" | "data" | "quant" | "markets" | "accounting"
  | "sales" | "marketing" | "engineering" | "pre-health" | "health-pro" | "research-early" | "med-school" | "residency" | "physician"
  | "law-school" | "law" | "pre-law" | "phd" | "research" | "policy" | "education" | "nonprofit" | "startup" | "mba" | "masters";
type Field = {
  sat: number; // typical satisfaction, 1 to 5
  years: [number, number]; // stay before the next move
  comp: [Band, Band]; // first three years out, then later
  hours: string;
  promote?: Record<string, [role: string, years: [number, number], org?: string]>; // the next rung, by current role
  exits: Pick[]; // when it went well or fine: the field's usual next steps
  switches: Pick[]; // when they didn't like it
  school?: boolean; // a degree: fixed length, then exits
  terminal?: boolean; // people stay (physicians)
};

const POOLS: Record<string, string[]> = {
  "@bank": ["goldman-sachs", "morgan-stanley", "jpmorgan", "evercore", "centerview-partners", "lazard", "pjt-partners", "moelis", "bank-of-america", "citi", "jefferies", "houlihan-lokey", "william-blair", "harris-williams"],
  "@pe": ["blackstone", "kkr", "apollo-global-management", "carlyle", "tpg", "warburg-pincus", "bain-capital", "advent-international", "thoma-bravo", "vista-equity-partners", "hig-capital", "gtcr", "pe-unlisted", "pe-unlisted", "pe-unlisted"],
  "@growth": ["general-atlantic", "insight-partners", "summit-partners", "ta-associates", "pe-unlisted"],
  "@hf": ["citadel", "millennium-management", "point72", "balyasny-asset-management", "viking-global-investors", "de-shaw", "two-sigma", "elliott-management", "coatue-management", "investment-firm-unlisted"],
  "@credit": ["ares-management", "blue-owl", "golub-capital", "apollo-global-management", "investment-firm-unlisted"],
  "@am": ["blackrock", "fidelity-investments", "wellington-management", "pimco", "investment-firm-unlisted"],
  "@vc": ["sequoia-capital", "andreessen-horowitz", "accel", "general-catalyst", "lightspeed-venture-partners", "index-ventures", "vc-unlisted", "vc-unlisted"],
  "@mbb": ["mckinsey", "bcg", "bain"],
  "@consult": ["oliver-wyman", "lek-consulting", "kearney", "monitor-deloitte", "accenture", "ey-parthenon", "alvarez-and-marsal", "consulting-unlisted"],
  "@govcon": ["booz-allen-hamilton", "guidehouse", "accenture"],
  "@econ": ["analysis-group", "cornerstone-research", "charles-river-associates", "econ-unlisted"],
  "@big4": ["deloitte", "pwc", "ey", "kpmg"],
  "@corp": ["company-unlisted", "company-unlisted", "company-unlisted", "apple", "amazon", "microsoft", "google", "procter-gamble", "pepsico", "nike", "general-motors", "ford", "ge-aerospace"],
  "@tech": ["google", "meta", "apple", "amazon", "microsoft", "nvidia", "netflix", "salesforce", "uber", "airbnb", "linkedin", "stripe", "databricks", "snowflake", "tech-unlisted", "tech-unlisted"],
  "@ai": ["openai", "anthropic", "scale-ai", "google", "meta", "nvidia", "tech-unlisted"],
  "@startup": ["startup-unlisted", "startup-unlisted", "startup-unlisted", "stripe", "ramp", "figma", "scale-ai", "databricks", "stealth-startup"],
  "@quant": ["jane-street", "citadel-securities", "hudson-river-trading", "optiver", "susquehanna-international-group", "jump-trading", "imc-trading", "drw", "five-rings", "tower-research-capital", "two-sigma", "de-shaw"],
  "@cpg": ["procter-gamble", "pepsico", "unilever", "general-mills", "nike", "company-unlisted"],
  "@eng": ["spacex", "boeing", "lockheed-martin", "northrop-grumman", "ge-aerospace", "tesla", "general-motors", "ford", "engineering-unlisted", "engineering-unlisted"],
  "@aero": ["spacex", "boeing", "lockheed-martin", "northrop-grumman", "ge-aerospace"],
  "@biglaw": ["skadden", "kirkland-and-ellis", "davis-polk", "sullivan-and-cromwell", "cravath", "wachtell-lipton", "law-firm-unlisted", "law-firm-unlisted"],
  "@gov": ["gov-unlisted", "gov-unlisted", "us-treasury", "federal-reserve", "sec", "world-bank", "imf"],
};

const FIELDS: Record<FieldKey, Field> = {
  ib: {
    sat: 2.9, years: [2, 3], comp: ["100-150k", "150-200k"], hours: "70-85",
    promote: { "investment-banking-analyst": ["investment-banking-associate", [2, 3]], "investment-banking-associate": ["investment-banking-vice-president", [3, 4]] },
    exits: [["private-equity-associate", "@pe", 0.38], ["growth-equity-associate", "@growth", 0.05], ["hedge-fund-analyst", "@hf", 0.1], ["corporate-development-associate", "@corp", 0.13], ["credit-investment-analyst", "@credit", 0.05], ["venture-capital-associate", "@vc", 0.04], ["mba-student", "mba-program", 0.2], ["startup-operator", "@startup", 0.07], ["strategy-and-operations", "@corp", 0.05], ["chief-of-staff", "@startup", 0.05]],
    switches: [["corporate-development-associate", "@corp", 0.2], ["strategy-and-operations", "@corp", 0.15], ["product-manager", "@tech", 0.1], ["startup-operator", "@startup", 0.15], ["mba-student", "mba-program", 0.12], ["jd-student", "law-school", 0.06], ["founder", "startup-unlisted", 0.05], ["policy-analyst", "@gov", 0.04], ["chief-of-staff", "@startup", 0.08], ["management-consultant", "@consult", 0.05]],
  },
  pe: {
    sat: 3.4, years: [2, 3], comp: ["200-300k", "300-500k"], hours: "55-70",
    promote: { "private-equity-associate": ["private-equity-senior-associate", [2, 3]], "private-equity-senior-associate": ["private-equity-vice-president", [3, 4]], "growth-equity-associate": ["private-equity-senior-associate", [2, 3]] },
    exits: [["mba-student", "mba-program", 0.42], ["private-equity-associate", "@pe", 0.2], ["venture-capital-associate", "@vc", 0.05], ["growth-equity-associate", "@growth", 0.05], ["strategy-and-operations-lead", "@corp", 0.15], ["corporate-development-associate", "@corp", 0.1], ["hedge-fund-analyst", "@hf", 0.05], ["founder", "startup-unlisted", 0.05]],
    switches: [["strategy-and-operations-lead", "@corp", 0.3], ["startup-operator", "@startup", 0.25], ["founder", "startup-unlisted", 0.1], ["mba-student", "mba-program", 0.25], ["chief-of-staff", "@startup", 0.1]],
  },
  buyside: {
    sat: 3.5, years: [2, 3], comp: ["150-200k", "200-300k"], hours: "55-70",
    promote: { "hedge-fund-analyst": ["portfolio-manager", [3, 4]], "asset-management-analyst": ["investment-analyst", [2, 3]], "investment-analyst": ["portfolio-manager", [3, 4]], "equity-research-associate": ["investment-analyst", [2, 3]] },
    exits: [["hedge-fund-analyst", "@hf", 0.3], ["mba-student", "mba-program", 0.26], ["family-office-analyst", "investment-firm-unlisted", 0.1], ["corporate-development-associate", "@corp", 0.1], ["private-equity-associate", "@pe", 0.1], ["venture-capital-associate", "@vc", 0.05], ["startup-operator", "@startup", 0.1], ["founder", "startup-unlisted", 0.05]],
    switches: [["corporate-finance-manager", "@corp", 0.2], ["strategy-and-operations", "@corp", 0.2], ["mba-student", "mba-program", 0.25], ["startup-operator", "@startup", 0.2], ["data-scientist", "@tech", 0.1], ["policy-analyst", "@gov", 0.05]],
  },
  vc: {
    sat: 3.8, years: [2, 3], comp: ["150-200k", "200-300k"], hours: "45-55",
    promote: { "venture-capital-associate": ["venture-capital-partner", [4, 6]] },
    exits: [["mba-student", "mba-program", 0.3], ["founder", "startup-unlisted", 0.2], ["startup-operator", "@startup", 0.2], ["venture-capital-associate", "@vc", 0.15], ["product-manager", "@tech", 0.1], ["growth-equity-associate", "@growth", 0.05]],
    switches: [["startup-operator", "@startup", 0.3], ["founder", "startup-unlisted", 0.2], ["mba-student", "mba-program", 0.2], ["strategy-and-operations-lead", "@corp", 0.2], ["product-manager", "@tech", 0.1]],
  },
  consulting: {
    sat: 3.3, years: [2, 3], comp: ["100-150k", "150-200k"], hours: "55-70",
    promote: { "consulting-business-analyst": ["management-consultant", [2, 3]], "management-consultant": ["engagement-manager", [2, 3]], "economic-consulting-analyst": ["economic-consulting-associate", [2, 3]], "healthcare-consultant": ["management-consultant", [2, 3]], "technology-consultant": ["project-manager", [2, 3]] },
    exits: [["mba-student", "mba-program", 0.21], ["strategy-and-operations", "@corp", 0.18], ["management-consultant", "@consult", 0.14], ["product-manager", "@tech", 0.12], ["private-equity-associate", "@pe", 0.06], ["founder", "startup-unlisted", 0.06], ["startup-operator", "@startup", 0.08], ["chief-of-staff", "@startup", 0.06], ["corporate-development-associate", "@corp", 0.05], ["investment-analyst", "@am", 0.03]],
    switches: [["strategy-and-operations", "@corp", 0.28], ["startup-operator", "@startup", 0.22], ["mba-student", "mba-program", 0.12], ["product-manager", "@tech", 0.12], ["policy-analyst", "@gov", 0.05], ["program-associate", "nonprofit-unlisted", 0.05], ["founder", "startup-unlisted", 0.05], ["teacher", "nonprofit-unlisted", 0.02], ["jd-student", "law-school", 0.04], ["phd-student", "phd-program", 0.04]],
  },
  corporate: {
    sat: 3.4, years: [1, 3], comp: ["60-100k", "100-150k"], hours: "45-55",
    promote: { "fpa-analyst": ["corporate-finance-manager", [3, 4]], "financial-analyst": ["fpa-analyst", [2, 3]], "strategy-and-operations": ["strategy-and-operations-lead", [2, 3]], "corporate-development-associate": ["director", [3, 4]], "operations-analyst": ["strategy-and-operations", [2, 3]], "rotational-program-associate": ["financial-analyst", [2, 2]] },
    exits: [["strategy-and-operations-lead", "@corp", 0.3], ["mba-student", "mba-program", 0.15], ["startup-operator", "@startup", 0.15], ["chief-of-staff", "@startup", 0.1], ["product-manager", "@tech", 0.1], ["corporate-finance-manager", "@corp", 0.1], ["founder", "startup-unlisted", 0.05], ["management-consultant", "@consult", 0.05]],
    switches: [["product-manager", "@tech", 0.2], ["startup-operator", "@startup", 0.2], ["mba-student", "mba-program", 0.2], ["teacher", "nonprofit-unlisted", 0.05], ["program-associate", "nonprofit-unlisted", 0.05], ["policy-analyst", "@gov", 0.05], ["data-analyst", "@tech", 0.1], ["brand-manager", "@cpg", 0.1], ["founder", "startup-unlisted", 0.05]],
  },
  "tech-eng": {
    sat: 3.7, years: [1, 3], comp: ["150-200k", "200-300k"], hours: "45-55",
    promote: { "software-engineer": ["senior-software-engineer", [2, 3]], "senior-software-engineer": ["engineering-manager", [3, 4]], "data-engineer": ["senior-software-engineer", [2, 3]], "machine-learning-engineer": ["engineering-manager", [3, 4]] },
    exits: [["senior-software-engineer", "@tech", 0.35], ["machine-learning-engineer", "@ai", 0.12], ["software-engineer", "@startup", 0.15], ["product-manager", "@tech", 0.1], ["founder", "startup-unlisted", 0.08], ["software-engineer", "@quant", 0.04], ["engineering-manager", "@startup", 0.08], ["masters-student", "masters-program", 0.03], ["data-scientist", "@tech", 0.05], ["mba-student", "mba-program", 0.04]],
    switches: [["product-manager", "@tech", 0.25], ["founder", "startup-unlisted", 0.15], ["startup-operator", "@startup", 0.15], ["data-scientist", "@tech", 0.1], ["product-designer", "@tech", 0.05], ["mba-student", "mba-program", 0.1], ["teacher", "nonprofit-unlisted", 0.05], ["policy-analyst", "@gov", 0.05], ["phd-student", "phd-program", 0.1]],
  },
  product: {
    sat: 3.7, years: [1, 3], comp: ["150-200k", "200-300k"], hours: "45-55",
    promote: { "associate-product-manager": ["product-manager", [2, 2]], "product-manager": ["director", [3, 4]] },
    exits: [["product-manager", "@tech", 0.4], ["product-manager", "@startup", 0.2], ["founder", "startup-unlisted", 0.12], ["mba-student", "mba-program", 0.1], ["venture-capital-associate", "@vc", 0.05], ["chief-of-staff", "@startup", 0.05], ["strategy-and-operations-lead", "@corp", 0.08], ["mba-student", "mba-program", 0.06]],
    switches: [["startup-operator", "@startup", 0.2], ["founder", "startup-unlisted", 0.15], ["strategy-and-operations", "@corp", 0.15], ["mba-student", "mba-program", 0.15], ["product-designer", "@tech", 0.05], ["brand-manager", "@cpg", 0.1], ["data-scientist", "@tech", 0.1], ["program-associate", "nonprofit-unlisted", 0.05], ["teacher", "nonprofit-unlisted", 0.05]],
  },
  data: {
    sat: 3.6, years: [1, 3], comp: ["100-150k", "150-200k"], hours: "45-55",
    promote: { "data-analyst": ["data-scientist", [2, 3]], "data-scientist": ["director", [3, 4]], "actuarial-analyst": ["actuary", [3, 4]] },
    exits: [["data-scientist", "@tech", 0.35], ["machine-learning-engineer", "@ai", 0.15], ["product-manager", "@tech", 0.12], ["data-scientist", "@startup", 0.12], ["quantitative-researcher", "@quant", 0.05], ["phd-student", "phd-program", 0.05], ["data-engineer", "@tech", 0.08], ["founder", "startup-unlisted", 0.04], ["masters-student", "masters-program", 0.04], ["mba-student", "mba-program", 0.03]],
    switches: [["product-manager", "@tech", 0.2], ["strategy-and-operations", "@corp", 0.15], ["mba-student", "mba-program", 0.12], ["phd-student", "phd-program", 0.1], ["policy-analyst", "@gov", 0.1], ["teacher", "nonprofit-unlisted", 0.05], ["startup-operator", "@startup", 0.15], ["management-consultant", "@consult", 0.05], ["program-associate", "nonprofit-unlisted", 0.05], ["founder", "startup-unlisted", 0.05]],
  },
  quant: {
    sat: 3.8, years: [2, 3], comp: ["200-300k", "300-500k"], hours: "55-70",
    promote: { "quantitative-trader": ["portfolio-manager", [4, 5]], "quantitative-researcher": ["portfolio-manager", [4, 5]] },
    exits: [["quantitative-trader", "@quant", 0.4], ["portfolio-manager", "@hf", 0.1], ["software-engineer", "@startup", 0.15], ["machine-learning-engineer", "@ai", 0.1], ["phd-student", "phd-program", 0.05], ["founder", "startup-unlisted", 0.1], ["quantitative-researcher", "@quant", 0.1]],
    switches: [["software-engineer", "@tech", 0.3], ["founder", "startup-unlisted", 0.2], ["data-scientist", "@tech", 0.15], ["phd-student", "phd-program", 0.1], ["teacher", "nonprofit-unlisted", 0.05], ["startup-operator", "@startup", 0.15], ["policy-analyst", "@gov", 0.05]],
  },
  markets: {
    sat: 3.3, years: [2, 3], comp: ["100-150k", "150-200k"], hours: "55-70",
    promote: { "sales-and-trading-analyst": ["trader", [2, 3]], "commercial-banking-analyst": ["associate", [2, 3]], "wealth-management-analyst": ["financial-advisor", [2, 3]], "associate": ["vice-president", [3, 4]] },
    exits: [["hedge-fund-analyst", "@hf", 0.25], ["asset-management-analyst", "@am", 0.15], ["trader", "@bank", 0.15], ["mba-student", "mba-program", 0.22], ["investment-banking-analyst", "@bank", 0.08], ["fpa-analyst", "@corp", 0.1], ["credit-investment-analyst", "@credit", 0.07], ["startup-operator", "@startup", 0.05]],
    switches: [["financial-analyst", "@corp", 0.2], ["strategy-and-operations", "@corp", 0.15], ["mba-student", "mba-program", 0.2], ["data-analyst", "@tech", 0.1], ["startup-operator", "@startup", 0.15], ["teacher", "nonprofit-unlisted", 0.05], ["policy-analyst", "@gov", 0.05], ["account-executive", "@tech", 0.1]],
  },
  accounting: {
    sat: 3.0, years: [2, 3], comp: ["60-100k", "100-150k"], hours: "45-55",
    promote: { "audit-associate": ["audit-senior", [2, 3]], "staff-accountant": ["senior-accountant", [2, 3]], "tax-associate": ["senior-accountant", [2, 3]] },
    exits: [["fpa-analyst", "@corp", 0.25], ["investment-banking-analyst", "@bank", 0.1], ["corporate-development-associate", "@corp", 0.1], ["senior-accountant", "@corp", 0.15], ["corporate-finance-manager", "@corp", 0.15], ["mba-student", "mba-program", 0.08], ["private-equity-associate", "@pe", 0.05], ["financial-analyst", "@startup", 0.07], ["forensic-accountant", "accounting-unlisted", 0.05]],
    switches: [["fpa-analyst", "@corp", 0.25], ["data-analyst", "@tech", 0.1], ["mba-student", "mba-program", 0.15], ["startup-operator", "@startup", 0.1], ["teacher", "nonprofit-unlisted", 0.05], ["budget-analyst", "@gov", 0.1], ["account-executive", "@tech", 0.05], ["technology-consultant", "@consult", 0.1], ["brand-manager", "@cpg", 0.05], ["product-manager", "@tech", 0.05]],
  },
  sales: {
    sat: 3.1, years: [1, 2], comp: ["60-100k", "100-150k"], hours: "45-55",
    promote: { "sales-development-representative": ["account-executive", [1, 2]], "sales-associate": ["account-executive", [2, 3]] },
    exits: [["account-executive", "@tech", 0.35], ["account-executive", "@startup", 0.2], ["business-development-associate", "@startup", 0.1], ["product-manager", "@tech", 0.05], ["startup-operator", "@startup", 0.1], ["marketing-associate", "@tech", 0.05], ["mba-student", "mba-program", 0.05], ["founder", "startup-unlisted", 0.05], ["solutions-engineer", "@tech", 0.05]],
    switches: [["marketing-associate", "@cpg", 0.2], ["startup-operator", "@startup", 0.2], ["recruiter", "@tech", 0.1], ["teacher", "nonprofit-unlisted", 0.05], ["fundraising-associate", "nonprofit-unlisted", 0.1], ["mba-student", "mba-program", 0.1], ["data-analyst", "@tech", 0.1], ["policy-analyst", "@gov", 0.05], ["real-estate-agent", "real-estate-unlisted", 0.05]],
  },
  marketing: {
    sat: 3.4, years: [1, 3], comp: ["60-100k", "100-150k"], hours: "45-55",
    promote: { "assistant-brand-manager": ["brand-manager", [2, 3]], "marketing-associate": ["brand-manager", [2, 3]] },
    exits: [["brand-manager", "@cpg", 0.25], ["brand-manager", "@tech", 0.2], ["mba-student", "mba-program", 0.15], ["startup-operator", "@startup", 0.1], ["product-manager", "@tech", 0.1], ["social-media-manager", "media-unlisted", 0.05], ["founder", "startup-unlisted", 0.05], ["communications-associate", "@corp", 0.05], ["account-executive", "@tech", 0.05]],
    switches: [["product-manager", "@tech", 0.15], ["startup-operator", "@startup", 0.15], ["communications-associate", "nonprofit-unlisted", 0.1], ["account-executive", "@tech", 0.1], ["mba-student", "mba-program", 0.15], ["teacher", "nonprofit-unlisted", 0.05], ["data-analyst", "@tech", 0.1], ["journalist", "media-unlisted", 0.1], ["policy-analyst", "@gov", 0.05], ["real-estate-agent", "real-estate-unlisted", 0.05]],
  },
  engineering: {
    sat: 3.6, years: [2, 4], comp: ["60-100k", "100-150k"], hours: "45-55",
    promote: { "mechanical-engineer": ["engineering-manager", [4, 5]], "aerospace-engineer": ["engineering-manager", [4, 5]], "manufacturing-engineer": ["project-manager", [3, 4]], "industrial-engineer": ["project-manager", [3, 4]] },
    exits: [["mechanical-engineer", "@eng", 0.3], ["aerospace-engineer", "@aero", 0.1], ["masters-student", "masters-program", 0.1], ["product-manager", "@tech", 0.1], ["mba-student", "mba-program", 0.1], ["software-engineer", "@tech", 0.1], ["founder", "startup-unlisted", 0.05], ["startup-operator", "@startup", 0.05], ["technology-consultant", "@consult", 0.05], ["energy-analyst", "energy-unlisted", 0.05]],
    switches: [["software-engineer", "@tech", 0.25], ["product-manager", "@tech", 0.15], ["mba-student", "mba-program", 0.15], ["technology-consultant", "@consult", 0.1], ["teacher", "nonprofit-unlisted", 0.05], ["sustainability-analyst", "energy-unlisted", 0.1], ["startup-operator", "@startup", 0.1], ["data-scientist", "@tech", 0.1]],
  },
  "pre-health": {
    sat: 3.3, years: [1, 2], comp: ["<60k", "<60k"], hours: "45-55",
    exits: [["md-student", "medical-school", 0.55], ["physician-assistant", "hospital-unlisted", 0.08], ["biotech-research-associate", "pharma-unlisted", 0.1], ["public-health-analyst", "@gov", 0.07], ["healthcare-consultant", "@consult", 0.07], ["phd-student", "phd-program", 0.08], ["masters-student", "masters-program", 0.05]],
    switches: [["healthcare-consultant", "@consult", 0.2], ["biotech-research-associate", "pharma-unlisted", 0.15], ["public-health-analyst", "@gov", 0.15], ["data-analyst", "@tech", 0.1], ["teacher", "nonprofit-unlisted", 0.05], ["healthcare-administrator", "hospital-unlisted", 0.1], ["phd-student", "phd-program", 0.1], ["masters-student", "masters-program", 0.1], ["consulting-business-analyst", "trinity-life-sciences", 0.05]],
  },
  "health-pro": {
    sat: 3.6, years: [2, 3], comp: ["60-100k", "100-150k"], hours: "45-55",
    exits: [["physician-assistant", "hospital-unlisted", 0.3], ["healthcare-administrator", "hospital-unlisted", 0.2], ["masters-student", "masters-program", 0.15], ["healthcare-consultant", "@consult", 0.1], ["policy-analyst", "@gov", 0.1], ["mba-student", "mba-program", 0.1], ["startup-operator", "@startup", 0.05]],
    switches: [["healthcare-consultant", "@consult", 0.25], ["data-analyst", "@tech", 0.15], ["policy-analyst", "@gov", 0.15], ["mba-student", "mba-program", 0.15], ["startup-operator", "@startup", 0.15], ["teacher", "nonprofit-unlisted", 0.05], ["md-student", "medical-school", 0.1]],
  },
  "research-early": {
    sat: 3.4, years: [1, 2], comp: ["<60k", "60-100k"], hours: "45-55",
    exits: [["phd-student", "phd-program", 0.4], ["economic-consulting-analyst", "@econ", 0.1], ["data-scientist", "@tech", 0.15], ["policy-analyst", "@gov", 0.1], ["masters-student", "masters-program", 0.1], ["jd-student", "law-school", 0.05], ["biotech-research-associate", "pharma-unlisted", 0.05], ["management-consultant", "@consult", 0.05]],
    switches: [["data-analyst", "@tech", 0.2], ["policy-analyst", "@gov", 0.15], ["teacher", "nonprofit-unlisted", 0.1], ["consulting-business-analyst", "consulting-unlisted", 0.1], ["masters-student", "masters-program", 0.15], ["jd-student", "law-school", 0.1], ["program-associate", "nonprofit-unlisted", 0.1], ["startup-operator", "@startup", 0.1]],
  },
  "med-school": { sat: 3.4, years: [4, 4], comp: ["<60k", "<60k"], hours: "55-70", school: true, exits: [["resident-physician", "hospital-unlisted", 1]], switches: [] },
  residency: { sat: 3.2, years: [3, 5], comp: ["60-100k", "60-100k"], hours: "70-85", school: true, exits: [["physician", "hospital-unlisted", 0.92], ["healthcare-consultant", "@consult", 0.03], ["policy-analyst", "@gov", 0.03], ["founder", "startup-unlisted", 0.02]], switches: [] },
  physician: { sat: 3.7, years: [40, 40], comp: ["200-300k", "200-300k"], hours: "55-70", terminal: true, exits: [], switches: [] },
  "law-school": {
    sat: 3.2, years: [3, 3], comp: ["<60k", "<60k"], hours: "55-70", school: true,
    exits: [["associate-attorney", "@biglaw", 0.48], ["law-clerk", "gov-unlisted", 0.1], ["public-interest-attorney", "nonprofit-unlisted", 0.1], ["prosecutor", "gov-unlisted", 0.06], ["associate-attorney", "law-firm-unlisted", 0.16], ["in-house-counsel", "@corp", 0.04], ["policy-analyst", "@gov", 0.04], ["compliance-analyst", "@bank", 0.02]],
    switches: [],
  },
  law: {
    sat: 3.0, years: [2, 4], comp: ["200-300k", "200-300k"], hours: "70-85",
    promote: { "law-clerk": ["associate-attorney", [2, 3], "@biglaw"] },
    exits: [["in-house-counsel", "@corp", 0.25], ["associate-attorney", "@biglaw", 0.25], ["prosecutor", "gov-unlisted", 0.1], ["policy-analyst", "@gov", 0.05], ["public-interest-attorney", "nonprofit-unlisted", 0.1], ["compliance-analyst", "@bank", 0.05], ["associate-attorney", "law-firm-unlisted", 0.15], ["founder", "startup-unlisted", 0.05]],
    switches: [["in-house-counsel", "@corp", 0.3], ["policy-analyst", "@gov", 0.2], ["compliance-analyst", "@bank", 0.1], ["startup-operator", "@startup", 0.1], ["teacher", "nonprofit-unlisted", 0.05], ["program-associate", "nonprofit-unlisted", 0.1], ["mba-student", "mba-program", 0.05], ["founder", "startup-unlisted", 0.05], ["journalist", "media-unlisted", 0.05]],
  },
  "pre-law": {
    sat: 3.1, years: [1, 2], comp: ["<60k", "60-100k"], hours: "45-55",
    exits: [["jd-student", "law-school", 0.5], ["policy-analyst", "@gov", 0.15], ["compliance-analyst", "@bank", 0.1], ["program-associate", "nonprofit-unlisted", 0.05], ["masters-student", "masters-program", 0.05], ["consulting-business-analyst", "consulting-unlisted", 0.05], ["legislative-aide", "gov-unlisted", 0.1]],
    switches: [["policy-analyst", "@gov", 0.2], ["compliance-analyst", "@bank", 0.15], ["teacher", "nonprofit-unlisted", 0.1], ["program-associate", "nonprofit-unlisted", 0.15], ["jd-student", "law-school", 0.15], ["startup-operator", "@startup", 0.1], ["account-executive", "@tech", 0.05], ["masters-student", "masters-program", 0.1]],
  },
  phd: {
    sat: 3.3, years: [5, 6], comp: ["<60k", "<60k"], hours: "45-55", school: true,
    exits: [["postdoctoral-researcher", "phd-program", 0.32], ["assistant-professor", "phd-program", 0.15], ["research-scientist", "phd-program", 0.16], ["research-scientist", "pharma-unlisted", 0.08], ["data-scientist", "@tech", 0.08], ["quantitative-researcher", "@quant", 0.04], ["machine-learning-engineer", "@ai", 0.04], ["economist", "@gov", 0.05], ["research-scientist", "nonprofit-unlisted", 0.04], ["management-consultant", "@mbb", 0.04]],
    switches: [],
  },
  research: {
    sat: 3.5, years: [2, 3], comp: ["60-100k", "100-150k"], hours: "45-55",
    promote: { "assistant-professor": ["professor", [6, 7]] },
    exits: [["assistant-professor", "phd-program", 0.3], ["research-scientist", "pharma-unlisted", 0.2], ["research-scientist", "@tech", 0.15], ["data-scientist", "@tech", 0.15], ["postdoctoral-researcher", "phd-program", 0.1], ["policy-analyst", "@gov", 0.05], ["management-consultant", "@consult", 0.05]],
    switches: [["data-scientist", "@tech", 0.3], ["research-scientist", "pharma-unlisted", 0.2], ["management-consultant", "@consult", 0.15], ["policy-analyst", "@gov", 0.1], ["teacher", "nonprofit-unlisted", 0.1], ["startup-operator", "@startup", 0.1], ["founder", "startup-unlisted", 0.05]],
  },
  policy: {
    sat: 3.6, years: [1, 3], comp: ["60-100k", "100-150k"], hours: "45-55",
    exits: [["policy-analyst", "@gov", 0.3], ["jd-student", "law-school", 0.15], ["masters-student", "masters-program", 0.15], ["consulting-business-analyst", "@govcon", 0.1], ["program-associate", "nonprofit-unlisted", 0.1], ["foreign-service-officer", "gov-unlisted", 0.04], ["intelligence-analyst", "gov-unlisted", 0.04], ["economist", "@gov", 0.04], ["campaign-staffer", "gov-unlisted", 0.04], ["mba-student", "mba-program", 0.04]],
    switches: [["jd-student", "law-school", 0.2], ["consulting-business-analyst", "@govcon", 0.15], ["program-associate", "nonprofit-unlisted", 0.15], ["teacher", "nonprofit-unlisted", 0.1], ["startup-operator", "@startup", 0.1], ["data-analyst", "@tech", 0.1], ["mba-student", "mba-program", 0.1], ["communications-associate", "@corp", 0.1]],
  },
  education: {
    sat: 3.4, years: [2, 2], comp: ["<60k", "60-100k"], hours: "45-55",
    promote: { tutor: ["teacher", [2, 3], "nonprofit-unlisted"] },
    exits: [["teacher", "nonprofit-unlisted", 0.72], ["masters-student", "masters-program", 0.08], ["program-associate", "nonprofit-unlisted", 0.05], ["policy-analyst", "@gov", 0.04], ["jd-student", "law-school", 0.03], ["consulting-business-analyst", "consulting-unlisted", 0.02], ["mba-student", "mba-program", 0.02], ["director", "nonprofit-unlisted", 0.02], ["startup-operator", "@startup", 0.02]],
    switches: [["program-associate", "nonprofit-unlisted", 0.2], ["policy-analyst", "@gov", 0.15], ["jd-student", "law-school", 0.1], ["masters-student", "masters-program", 0.15], ["consulting-business-analyst", "consulting-unlisted", 0.1], ["startup-operator", "@startup", 0.1], ["data-analyst", "@tech", 0.1], ["mba-student", "mba-program", 0.05], ["communications-associate", "@corp", 0.05]],
  },
  nonprofit: {
    sat: 3.5, years: [1, 3], comp: ["<60k", "60-100k"], hours: "45-55",
    promote: { "program-associate": ["director", [3, 5]] },
    exits: [["program-associate", "nonprofit-unlisted", 0.35], ["masters-student", "masters-program", 0.2], ["policy-analyst", "@gov", 0.15], ["jd-student", "law-school", 0.07], ["mba-student", "mba-program", 0.05], ["consulting-business-analyst", "consulting-unlisted", 0.05], ["fundraising-associate", "nonprofit-unlisted", 0.05], ["startup-operator", "@startup", 0.05], ["teacher", "nonprofit-unlisted", 0.03]],
    switches: [["policy-analyst", "@gov", 0.2], ["consulting-business-analyst", "consulting-unlisted", 0.15], ["masters-student", "masters-program", 0.15], ["jd-student", "law-school", 0.1], ["teacher", "nonprofit-unlisted", 0.1], ["startup-operator", "@startup", 0.1], ["communications-associate", "@corp", 0.1], ["data-analyst", "@tech", 0.1]],
  },
  startup: {
    sat: 3.6, years: [1, 3], comp: ["100-150k", "150-200k"], hours: "55-70",
    promote: { "startup-operator": ["chief-operating-officer", [3, 4]] },
    exits: [["startup-operator", "@startup", 0.25], ["founder", "startup-unlisted", 0.15], ["product-manager", "@tech", 0.1], ["venture-capital-associate", "@vc", 0.08], ["chief-of-staff", "@startup", 0.08], ["mba-student", "mba-program", 0.08], ["strategy-and-operations-lead", "@corp", 0.18], ["business-development-associate", "@startup", 0.08]],
    switches: [["strategy-and-operations", "@corp", 0.25], ["product-manager", "@tech", 0.15], ["mba-student", "mba-program", 0.15], ["management-consultant", "@consult", 0.1], ["program-associate", "nonprofit-unlisted", 0.05], ["teacher", "nonprofit-unlisted", 0.05], ["venture-capital-associate", "@vc", 0.05], ["data-analyst", "@tech", 0.1], ["account-executive", "@tech", 0.1]],
  },
  mba: {
    sat: 3.6, years: [2, 2], comp: ["<60k", "<60k"], hours: "45-55", school: true,
    exits: [["management-consultant", "@mbb", 0.22], ["product-manager", "@tech", 0.21], ["founder", "startup-unlisted", 0.12], ["startup-operator", "@startup", 0.08], ["private-equity-senior-associate", "@pe", 0.08], ["venture-capital-associate", "@vc", 0.03], ["hedge-fund-analyst", "@hf", 0.04], ["investment-banking-associate", "@bank", 0.06], ["brand-manager", "@cpg", 0.04], ["strategy-and-operations-lead", "@corp", 0.06], ["corporate-development-associate", "@corp", 0.06]],
    switches: [],
  },
  masters: {
    sat: 3.5, years: [1, 2], comp: ["<60k", "<60k"], hours: "45-55", school: true,
    exits: [["data-scientist", "@tech", 0.2], ["software-engineer", "@tech", 0.15], ["mechanical-engineer", "@eng", 0.1], ["policy-analyst", "@gov", 0.1], ["technology-consultant", "@consult", 0.1], ["financial-analyst", "@corp", 0.1], ["research-assistant", "phd-program", 0.05], ["phd-student", "phd-program", 0.05], ["teacher", "nonprofit-unlisted", 0.05], ["program-associate", "nonprofit-unlisted", 0.05], ["staff-accountant", "@big4", 0.05]],
    switches: [],
  },
};

const ROLE_FIELD: Record<string, FieldKey> = {};
const put = (field: FieldKey, roles: string[]) => roles.forEach((r) => (ROLE_FIELD[r] = field));
put("ib", ["investment-banking-analyst", "investment-banking-associate", "investment-banking-vice-president"]);
put("pe", ["private-equity-associate", "private-equity-senior-associate", "private-equity-vice-president", "growth-equity-associate"]);
put("buyside", ["hedge-fund-analyst", "portfolio-manager", "investment-analyst", "asset-management-analyst", "credit-investment-analyst", "family-office-analyst", "equity-research-associate"]);
put("vc", ["venture-capital-associate", "venture-capital-partner"]);
put("consulting", ["consulting-business-analyst", "management-consultant", "engagement-manager", "technology-consultant", "healthcare-consultant", "economic-consulting-analyst", "economic-consulting-associate"]);
put("corporate", ["fpa-analyst", "financial-analyst", "corporate-finance-manager", "corporate-development-associate", "strategy-and-operations", "strategy-and-operations-lead", "chief-of-staff", "operations-analyst", "rotational-program-associate", "project-manager", "director"]);
put("tech-eng", ["software-engineer", "senior-software-engineer", "machine-learning-engineer", "data-engineer", "solutions-engineer", "engineering-manager", "security-engineer"]);
put("product", ["associate-product-manager", "product-manager", "product-designer"]);
put("data", ["data-scientist", "data-analyst", "actuarial-analyst", "actuary"]);
put("quant", ["quantitative-trader", "quantitative-researcher"]);
put("markets", ["sales-and-trading-analyst", "trader", "commercial-banking-analyst", "wealth-management-analyst", "financial-advisor", "credit-analyst", "risk-analyst", "associate", "vice-president"]);
put("accounting", ["audit-associate", "audit-senior", "staff-accountant", "senior-accountant", "tax-associate", "forensic-accountant", "valuation-analyst", "transaction-advisory-associate"]);
put("sales", ["sales-development-representative", "account-executive", "sales-associate", "business-development-associate", "recruiter", "real-estate-agent"]);
put("marketing", ["assistant-brand-manager", "brand-manager", "marketing-associate", "social-media-manager", "public-relations-associate", "communications-associate", "journalist"]);
put("engineering", ["mechanical-engineer", "aerospace-engineer", "manufacturing-engineer", "industrial-engineer", "energy-analyst", "sustainability-analyst"]);
put("pre-health", ["clinical-research-coordinator", "medical-scribe", "emergency-medical-technician"]);
put("health-pro", ["physician-assistant", "healthcare-administrator", "public-health-analyst", "biotech-research-associate"]);
put("research-early", ["research-assistant", "economic-research-assistant", "lab-technician"]);
put("med-school", ["md-student"]);
put("residency", ["resident-physician"]);
put("physician", ["physician"]);
put("law-school", ["jd-student"]);
put("law", ["associate-attorney", "law-clerk", "prosecutor", "public-interest-attorney", "in-house-counsel"]);
put("pre-law", ["paralegal", "legislative-aide", "compliance-analyst"]);
put("phd", ["phd-student"]);
put("research", ["postdoctoral-researcher", "research-scientist", "assistant-professor", "professor"]);
put("policy", ["policy-analyst", "budget-analyst", "economist", "foreign-service-officer", "intelligence-analyst", "campaign-staffer"]);
put("education", ["teacher", "tutor"]);
put("nonprofit", ["program-associate", "fundraising-associate", "community-organizer"]);
put("startup", ["founder", "startup-operator", "chief-operating-officer"]);
put("mba", ["mba-student"]);
put("masters", ["masters-student"]);

/** A research assistant at a hospital is on the medical-school track; anywhere else, on the PhD and policy track. */
function fieldOf(role: string, org: string): FieldKey {
  if (role === "research-assistant" && org === "hospital-unlisted") return "pre-health";
  const f = ROLE_FIELD[role];
  if (!f) throw new Error(`demo cohort: role "${role}" has no career field`);
  return f;
}

/** Seats people recruit for later in their careers, with odds by the field they're coming from. */
const COMPETITIVE: Record<string, { track: string; odds: Partial<Record<FieldKey | "*", number>> }> = {
  "private-equity-associate": { track: "private-equity", odds: { ib: 0.55, consulting: 0.35, accounting: 0.2, markets: 0.25, buyside: 0.4, pe: 0.8, "*": 0.15 } },
  "private-equity-senior-associate": { track: "private-equity", odds: { mba: 0.45, "*": 0.2 } },
  "growth-equity-associate": { track: "growth-equity", odds: { ib: 0.45, consulting: 0.35, pe: 0.7, "*": 0.15 } },
  "hedge-fund-analyst": { track: "hedge-funds", odds: { ib: 0.4, markets: 0.45, buyside: 0.6, quant: 0.5, mba: 0.45, "*": 0.15 } },
  "venture-capital-associate": { track: "venture-capital", odds: { startup: 0.35, product: 0.3, ib: 0.3, consulting: 0.3, mba: 0.4, vc: 0.7, "*": 0.15 } },
  "mba-student": { track: "mba", odds: { ib: 0.7, pe: 0.75, consulting: 0.7, buyside: 0.65, "tech-eng": 0.55, product: 0.55, "*": 0.5 } },
  "jd-student": { track: "law-school", odds: { "pre-law": 0.8, policy: 0.8, "*": 0.7 } },
  "md-student": { track: "med-school", odds: { "pre-health": 0.55, "*": 0.4 } },
  "phd-student": { track: "phd", odds: { "research-early": 0.6, masters: 0.55, "*": 0.4 } },
  "management-consultant": { track: "management-consulting", odds: { mba: 0.5, phd: 0.4, consulting: 0.3, "*": 0.2 } },
  "product-manager": { track: "product-management", odds: { "tech-eng": 0.5, consulting: 0.4, mba: 0.6, product: 0.8, "*": 0.3 } },
  "quantitative-trader": { track: "quant-trading", odds: { "tech-eng": 0.25, data: 0.25, quant: 0.8, "*": 0.15 } },
  "quantitative-researcher": { track: "quant-trading", odds: { phd: 0.35, data: 0.25, quant: 0.8, "*": 0.15 } },
  "investment-banking-analyst": { track: "investment-banking", odds: { accounting: 0.35, markets: 0.3, corporate: 0.2, "*": 0.15 } },
  "investment-banking-associate": { track: "investment-banking", odds: { mba: 0.6, accounting: 0.3, "*": 0.15 } },
  "machine-learning-engineer": { track: "machine-learning-ai", odds: { "tech-eng": 0.4, phd: 0.5, data: 0.35, quant: 0.5, "*": 0.15 } },
};

/** Where trackers come from for a recruiting attempt (school admissions have none). */
const TRACK_POOL: Record<string, string> = {
  "private-equity": "@pe", "growth-equity": "@growth", "hedge-funds": "@hf", "venture-capital": "@vc", "management-consulting": "@mbb",
  "product-management": "@tech", "quant-trading": "@quant", "investment-banking": "@bank", "machine-learning-ai": "@ai",
};

type Job = { role: string; org: string; group: string | null; field: FieldKey; chosen: boolean; planA?: boolean; years?: [number, number] };
type Stint = Job & { start: number; end: number | null; sat: number };
type Try = { track: string; cycle: number; outcome: "offer_accepted" | "offer_declined" | "no_offer" | "withdrew"; stage: string; next: number };
export type DemoCareer = { path: DemoPath; gradYear: number; gpaIdx: number; major: string; interests: string[]; gotA: boolean; stints: Stint[]; tries: Try[] };

function gauss(rng: () => number) {
  const u = Math.max(rng(), 1e-9), v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
const between = (rng: () => number, [a, b]: [number, number]) => a + Math.floor(rng() * (b - a + 1));
const pickOrg = (rng: () => number, ref: string, current: Job | null) => (ref === "same" ? current!.org : ref.startsWith("@") ? POOLS[ref][Math.floor(rng() * POOLS[ref].length)] : ref);
const failStage = (rng: () => number) => weighted(rng, [["applied", 0.3], ["interviewed", 0.4], ["final_round", 0.3]] as [string, number][]);

function nextMove(rng: () => number, f: Field, job: Job, sat: number, safe: boolean): Job {
  const competitive = (role: string) => Boolean(COMPETITIVE[role]) && ROLE_FIELD[role] !== job.field;
  if (f.school) {
    const list = f.exits.filter((p) => !safe || !competitive(p[0]));
    const [role, ref] = weighted(rng, (list.length ? list : f.exits).map((p) => [[p[0], p[1]] as [string, string], p[2]]));
    const org = pickOrg(rng, ref, job);
    return { role, org, group: null, field: fieldOf(role, org), chosen: false };
  }
  const mood = sat >= 4 ? 0 : sat <= 2 ? 2 : 1;
  const pPromote = [0.35, 0.15, 0.05][mood], pExit = [0.6, 0.65, 0.35][mood];
  const promo = f.promote?.[job.role];
  const r = rng();
  if (promo && r < pPromote) {
    const org = promo[2] ? pickOrg(rng, promo[2], job) : job.org;
    return { role: promo[0], org, group: promo[2] ? null : job.group, field: fieldOf(promo[0], org), chosen: false, years: promo[1] };
  }
  const switching = !(r < pPromote + pExit) && f.switches.length > 0;
  let list = (switching ? f.switches : f.exits).filter((p) => !safe || !competitive(p[0]));
  if (!list.length) list = [["strategy-and-operations", "@corp", 1]];
  const [role, ref] = weighted(rng, list.map((p) => [[p[0], p[1]] as [string, string], p[2]]));
  const org = pickOrg(rng, ref, job);
  return { role, org, group: null, field: fieldOf(role, org), chosen: switching };
}

/** One person's career from the recruiting cycle before graduation to now. Pure: slugs only. */
export function simulateCareer(rng: () => number, school: DemoSchool, rr: Map<string, number>, nowYear: number): DemoCareer {
  const path = weighted(rng, DEMO_PATHS.map((p) => [p, p.share[school.kind] * (school.boost?.[p.track] ?? 1)] as [DemoPath, number]));
  const tierIdx = school.tier - 1;
  const gpaIdx = Math.min(4, Math.max(0, Math.round(2.6 + (rng() - 0.5) * 3 - (school.tier - 1) * 0.4)));
  const gradYear = nowYear - 1 - Math.floor(rng() * 11); // classes of 2015 to 2025
  const major = weighted(rng, path.majors);
  const interests = path.interests.filter(() => rng() < 0.6).slice(0, 3).filter((x) => (INTERESTS as readonly string[]).includes(x));
  const entry = (): Job => {
    const k = rr.get(path.track) ?? 0;
    rr.set(path.track, k + 1);
    const org = path.offer.orgs[k % path.offer.orgs.length];
    const group = path.offer.groups.length ? path.offer.groups[Math.floor(k / path.offer.orgs.length) % path.offer.groups.length] : null;
    return { role: path.offer.role, org, group, field: fieldOf(path.offer.role, org), chosen: false, planA: true };
  };
  const planB = (not?: Job): Job => {
    const picks = path.noOffer.filter((x) => !not || x[0] !== not.role || x[1] !== not.org);
    const [role, org] = weighted(rng, picks.map((x) => [[x[0], x[1]] as [string, string], x[2]]));
    return { role, org, group: null, field: fieldOf(role, org), chosen: false };
  };
  const stints: Stint[] = [];
  const tries: Try[] = [];
  let year = gradYear;
  // Work first, then apply: most medical students and many law students (AAMC MSQ 2025, LSAC 2024-25).
  if (path.gap && rng() < path.gap[0]) {
    const gapJob = planB();
    const gy = between(rng, path.gap[1]);
    const sat = Math.min(5, Math.max(1, Math.round(FIELDS[gapJob.field].sat + gauss(rng) * 0.9)));
    if (gradYear + gy > nowYear) return { path, gradYear, gpaIdx, major, interests, gotA: false, stints: [{ ...gapJob, start: gradYear, end: null, sat }], tries };
    stints.push({ ...gapJob, start: gradYear, end: gradYear + gy, sat });
    year = gradYear + gy;
  }
  const pA = Math.min(0.95, Math.max(0.05, path.success[tierIdx] + (gpaIdx - 2) * 0.06 + (stints.length ? 0.05 : 0)));
  const r = rng();
  const outcome: Try["outcome"] = r < pA ? "offer_accepted" : r < pA + 0.04 ? "offer_declined" : r < pA + 0.08 ? "withdrew" : "no_offer";
  let gotA = outcome === "offer_accepted";
  let job: Job = gotA ? entry() : planB(stints[0]);
  tries.push({ track: path.track, cycle: year - 1, outcome, stage: gotA || outcome === "offer_declined" ? "offer" : outcome === "withdrew" ? "interviewed" : failStage(rng), next: stints.length });
  let retried = outcome === "offer_declined"; // they turned it down; no second try
  for (let hop = 0; hop < 9; hop++) {
    const f = FIELDS[job.field];
    const planAField = FIELDS[fieldOf(path.offer.role, path.offer.orgs[0])] === f;
    const mean = f.sat + (job.planA ? 0.3 : 0) + (stints.length === 0 && !gotA ? -0.2 : 0) + (job.chosen ? 0.25 : 0) + (planAField && !job.planA && !gotA ? -0.1 : 0);
    const sat = Math.min(5, Math.max(1, Math.round(mean + gauss(rng) * 0.9)));
    const settledIn = !f.school && year - gradYear >= 4 ? 1 + Math.floor(rng() * 3) : 0; // after the early moves, people stay longer
    const tenure = f.terminal ? 99 : between(rng, job.years ?? f.years) + settledIn + (sat >= 4 && !f.school && rng() < 0.4 ? 1 + Math.floor(rng() * 2) : 0);
    const end = year + tenure;
    if (end > nowYear) {
      stints.push({ ...job, start: year, end: null, sat });
      break;
    }
    stints.push({ ...job, start: year, end, sat });
    year = end;
    let next: Job | null = null;
    let triedNow = false;
    // Missed Plan A: about half try again after the first job (a lateral move, reapplying, an experienced hire).
    // Only early on: three years out (five for medical and law school, where reapplying is common).
    if (!gotA && !retried && year - gradYear <= (path.gap ? 5 : 3) && rng() < path.retry[0]) {
      retried = true;
      triedNow = true;
      const ok = rng() < path.retry[1][tierIdx];
      tries.push({ track: path.track, cycle: year - 1, outcome: ok ? "offer_accepted" : "no_offer", stage: ok ? "offer" : failStage(rng), next: stints.length });
      if (ok) {
        next = { ...entry(), chosen: true };
        gotA = true;
      }
    }
    if (!next) {
      // One recruiting season a year: after a failed retry, the next move is one that needs no recruiting.
      next = nextMove(rng, f, job, sat, triedNow);
      const seat = COMPETITIVE[next.role];
      if (seat && next.field !== job.field && !tries.some((x) => x.track === seat.track && x.cycle === year - 1)) {
        const ok = rng() < (seat.odds[job.field] ?? seat.odds["*"] ?? 0.2);
        tries.push({ track: seat.track, cycle: year - 1, outcome: ok ? "offer_accepted" : "no_offer", stage: ok ? "offer" : failStage(rng), next: stints.length });
        if (ok && seat.track === path.track) gotA = true; // got into Plan A by another road (a lateral move into banking, say)
        if (!ok) {
          if (!f.school && rng() < 0.5) {
            // Didn't get it: stay a year or two longer, then move somewhere that doesn't need recruiting for.
            const extra = 1 + Math.floor(rng() * 2);
            const last = stints[stints.length - 1];
            tries[tries.length - 1].next = stints.length - 1;
            if (year + extra > nowYear) {
              last.end = null;
              break;
            }
            last.end = year + extra;
            year += extra;
          }
          next = nextMove(rng, f, job, sat, true);
        }
      }
    }
    job = next;
  }
  return { path, gradYear, gpaIdx, major, interests, gotA, stints, tries };
}

const SCHOOL_ORGS = new Set(["mba-program", "law-school", "medical-school", "phd-program", "masters-program"]);
/** Broad career families, for comparing with surveys that ask whether people still work in the career they intended. */
const FAMILY: Record<FieldKey, string> = {
  ib: "finance", pe: "finance", buyside: "finance", vc: "finance", markets: "finance", quant: "finance", consulting: "consulting",
  corporate: "business", accounting: "business", sales: "business", marketing: "business", "tech-eng": "tech", product: "tech", data: "tech", startup: "tech",
  engineering: "engineering", "pre-health": "health", "health-pro": "health", "med-school": "health", residency: "health", physician: "health",
  "law-school": "law", law: "law", "pre-law": "law", phd: "research", research: "research", "research-early": "research", policy: "policy",
  education: "education", nonprofit: "nonprofit", mba: "school", masters: "school",
};

/** How the generated careers compare with the sources above (for the calibration table in DECISIONS.md D-074). */
export function demoCohortStats(careers: DemoCareer[], nowYear = 2026) {
  const pct = (a: number, b: number) => (b ? Math.round((1000 * a) / b) / 10 : 0);
  const five = careers.filter((c) => nowYear - c.gradYear >= 5);
  const working5 = five.filter((c) => !c.stints.some((s) => s.start < c.gradYear + 5 && SCHOOL_ORGS.has(s.org)));
  const employers5 = working5.map((c) => new Set(c.stints.filter((s) => s.start < c.gradYear + 5).map((s) => s.org)).size);
  const employerTenure = (c: DemoCareer) => {
    let k = c.stints.length - 1;
    while (k > 0 && c.stints[k - 1].org === c.stints[k].org) k--;
    return nowYear - c.stints[k].start;
  };
  const firstJobs = careers.map((c) => c.stints[0]).filter((s) => s.end !== null && !SCHOOL_ORGS.has(s.org)).map((s) => s.end! - s.start).sort((a, b) => a - b);
  const intended = (c: DemoCareer) => FAMILY[fieldOf(c.path.offer.role, c.path.offer.orgs[0])];
  const FINANCE_IN_COMPANIES = new Set(["corporate-development-associate", "fpa-analyst", "financial-analyst", "corporate-finance-manager"]);
  const nowIn = (c: DemoCareer) => {
    const s = c.stints[c.stints.length - 1];
    return FINANCE_IN_COMPANIES.has(s.role) ? "finance" : FAMILY[s.field];
  };
  const settled = five.filter((c) => nowIn(c) !== "school");
  const awayFromPlan = settled.filter((c) => nowIn(c) !== intended(c));
  const current = careers.filter((c) => nowYear - c.gradYear >= 4 && !FIELDS[c.stints[c.stints.length - 1].field].school).map(employerTenure).sort((a, b) => a - b);
  const md = careers.flatMap((c) => c.stints.filter((s) => s.role === "md-student").map((s) => s.start - c.gradYear));
  const jd = careers.flatMap((c) => c.stints.filter((s) => s.role === "jd-student").map((s) => s.start - c.gradYear));
  const phdDone = careers.flatMap((c) => c.stints.flatMap((s, i) => (s.role === "phd-student" && s.end !== null && c.stints[i + 1] ? [c.stints[i + 1].role] : [])));
  const mbaFrom = careers.flatMap((c) => c.stints.flatMap((s, i) => (s.role === "mba-student" && i > 0 ? [c.stints[i - 1].field] : [])));
  const teachers = careers.filter((c) => c.stints[0].role === "teacher" && c.stints[0].end !== null);
  const stillTeaching = teachers.filter((c) => c.stints[0].end! - c.stints[0].start > 2 || c.stints[1]?.role === "teacher");
  const triesPer = careers.reduce((n, c) => n + c.tries.length, 0) / careers.length;
  const tried = careers.filter((c) => c.tries.length);
  const missed = tried.filter((c) => c.tries[0].outcome === "no_offer" || c.tries[0].outcome === "withdrew");
  const later = missed.filter((c) => c.tries.some((t, i) => i > 0 && t.track === c.path.track && t.outcome === "offer_accepted"));
  return {
    people: careers.length,
    planAFirstTry: pct(tried.filter((c) => c.tries[0].outcome === "offer_accepted").length, tried.length),
    missedPlanAThenGotItLater: pct(later.length, missed.length),
    recruitingAttemptsPerPerson: Math.round(triesPer * 100) / 100,
    employersInFirstFiveYears: Math.round((employers5.reduce((a, b) => a + b, 0) / Math.max(1, employers5.length)) * 100) / 100,
    medianFirstJobYears: firstJobs[Math.floor(firstJobs.length / 2)] ?? 0,
    notInIntendedCareerAfterFiveYears: pct(awayFromPlan.length, settled.length),
    notInIntendedCareerAfterFiveYearsGotPlanA: pct(awayFromPlan.filter((c) => c.tries[0]?.outcome === "offer_accepted").length, settled.filter((c) => c.tries[0]?.outcome === "offer_accepted").length),
    medianYearsWithCurrentEmployer: current[Math.floor(current.length / 2)] ?? 0,
    mdStudentsWithGapYear: pct(md.filter((g) => g >= 1).length, md.length),
    jdStudentsWhoWorkedFirst: pct(jd.filter((g) => g >= 1).length, jd.length),
    phdToPostdoc: pct(phdDone.filter((r) => r === "postdoctoral-researcher").length, phdDone.length),
    mbaFromConsulting: pct(mbaFrom.filter((f) => f === "consulting").length, mbaFrom.length),
    mbaFromFinance: pct(mbaFrom.filter((f) => ["ib", "pe", "buyside", "markets", "vc"].includes(f)).length, mbaFrom.length),
    mbaFromTech: pct(mbaFrom.filter((f) => ["tech-eng", "product", "data"].includes(f)).length, mbaFrom.length),
    teachersStillTeachingAfterTwoYears: pct(stillTeaching.length, teachers.length),
  };
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function weighted<T>(rng: () => number, items: [T, number][]): T {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [item, w] of items) if ((r -= w) <= 0) return item;
  return items[items.length - 1][0];
}

async function chunked<T>(rows: T[], size: number, fn: (c: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += size) await fn(rows.slice(i, i + size));
}

/** Every person at one school, simulated in memory (no database). */
export function simulateSchool(schoolIndex: number, opts: { perSchool?: number; seed?: number; nowYear?: number } = {}): DemoCareer[] {
  const school = DEMO_SCHOOLS[schoolIndex];
  const rng = mulberry32((opts.seed ?? 2026) * 7919 + schoolIndex * 104729);
  const rr = new Map<string, number>(); // round-robin over Plan A employers, so each one gets enough people to show
  return Array.from({ length: opts.perSchool ?? DEMO_PER_SCHOOL }, () => simulateCareer(rng, school, rr, opts.nowYear ?? 2026));
}

/** The directory entry each demo school maps to here, or null where this database doesn't list it. */
export async function resolveDemoSchools(db: Db): Promise<(number | null)[]> {
  const rows = await db.select({ id: t.schools.id, slug: t.schools.slug }).from(t.schools).where(inArray(t.schools.slug, DEMO_SCHOOLS.flatMap((s) => s.slugs)));
  const bySlug = new Map(rows.map((r) => [r.slug, r.id]));
  return DEMO_SCHOOLS.map((s) => s.slugs.map((slug) => bySlug.get(slug)).find((id) => id !== undefined) ?? null);
}

const emailPrefix = (schoolIndex: number) => `demo-${String(schoolIndex).padStart(2, "0")}-`;

/**
 * Writes (or rewrites) one school's demo students. Re-running a school replaces its students, so a load
 * that stopped halfway can simply run again. Returns how many people were written (0 if the school isn't
 * in this database's directory). One transaction per school (D-075): a load cut off by the server's time
 * limit leaves nothing behind, so a school with demo people is always complete and a resumed load skips it.
 */
export async function loadDemoSchool(db: Db, schoolIndex: number, opts: { perSchool?: number; seed?: number; nowYear?: number } = {}): Promise<number> {
  return db.transaction((tx) => writeDemoSchool(tx as unknown as Db, schoolIndex, opts));
}

/**
 * Employer ids for every firm a school's demo people can name. Matches the firm's slug, then its name or an
 * alias written as a slug, because on a database where a firm arrived first from another list (SEC, the
 * internship feed) it keeps that list's slug ("general-mills-inc") under the curated name. A firm that
 * isn't there at all is added from the same seed files `npm run db:seed` uses (D-075).
 */
async function demoOrgIds(db: Db, careers: DemoCareer[]): Promise<Map<string, number>> {
  const wanted = new Set<string>([...SCHOOL_ORGS, ...Object.values(POOLS).flat()]);
  for (const c of careers) {
    for (const s of c.stints) wanted.add(s.org);
    for (const o of c.path.offer.orgs) wanted.add(o);
    for (const [, o] of c.path.noOffer) if (o !== "same" && !o.startsWith("@")) wanted.add(o);
  }
  const read = async () => {
    const rows = await db.select({ id: t.orgs.id, slug: t.orgs.slug, name: t.orgs.name, aliases: t.orgs.aliases, source: t.orgs.source }).from(t.orgs);
    const ids = new Map(rows.map((o) => [o.slug, o.id]));
    // Curated and taxonomy names win over imported and auto-added ones that slug the same way.
    const rank = (src: string) => (src === "curated" ? 0 : src === "auto" ? 2 : 1);
    for (const o of rows.sort((a, b) => rank(a.source) - rank(b.source))) {
      for (const n of [o.name, ...(o.aliases ?? [])]) if (slugify(n) && !ids.has(slugify(n))) ids.set(slugify(n), o.id);
    }
    return ids;
  };
  let ids = await read();
  const missing = [...wanted].filter((slug) => !ids.has(slug));
  if (missing.length) {
    type TaxOrg = [string, string, string | null, string | null, string[], string?];
    const seeds = new Map<string, { name: string; type: string; naics2: string | null; aliases: string[] }>();
    for (const [name, type, naics2, , aliases, slug] of taxonomyFile.orgs as TaxOrg[]) seeds.set(slug ?? slugify(name), { name, type, naics2, aliases });
    for (const [name, type, naics2, aliases] of firmsFile.firms as [string, string, string | null, string[]][]) if (!seeds.has(slugify(name))) seeds.set(slugify(name), { name, type, naics2, aliases });
    const adds = missing.flatMap((slug) => (seeds.has(slug) ? [{ ...seeds.get(slug)!, slug, type: seeds.get(slug)!.type as never, source: "curated" as const }] : []));
    if (adds.length) {
      await db.insert(t.orgs).values(adds).onConflictDoNothing();
      ids = await read();
    }
    const still = missing.filter((slug) => !ids.has(slug));
    if (still.length) throw new Error(`demo cohort: these employers aren't in the database or the seed files: ${still.join(", ")}`);
  }
  return ids;
}

/** Which demo schools (indexes into DEMO_SCHOOLS) have people loaded, from the reserved email addresses. */
export async function demoSchoolsLoaded(db: Db): Promise<number[]> {
  const rows = rowsOf<{ i: number }>(await db.execute(sql`select distinct substring(email from 6 for 2)::int as i from users where email like ${"demo-%@" + DEMO_EMAIL_DOMAIN} order by 1`));
  return rows.map((r) => Number(r.i));
}

async function writeDemoSchool(db: Db, schoolIndex: number, opts: { perSchool?: number; seed?: number; nowYear?: number }): Promise<number> {
  const school = DEMO_SCHOOLS[schoolIndex];
  if (!school) throw new Error(`demo cohort: no school ${schoolIndex}`);
  const schoolId = (await resolveDemoSchools(db))[schoolIndex];
  await db.delete(t.users).where(like(t.users.email, `${emailPrefix(schoolIndex)}%@${DEMO_EMAIL_DOMAIN}`));
  if (schoolId === null) return 0;

  const careers = simulateSchool(schoolIndex, opts);
  const orgs = await demoOrgIds(db, careers);
  const roles = new Map((await db.select({ id: t.roles.id, slug: t.roles.slug }).from(t.roles)).map((r) => [r.slug, r.id]));
  const tracks = new Map((await db.select({ id: t.tracks.id, slug: t.tracks.slug }).from(t.tracks)).map((r) => [r.slug, r.id]));
  const cities = new Map((await db.select({ id: t.cities.id, name: t.cities.name }).from(t.cities)).map((c) => [c.name, c.id]));
  const groups = new Map((await db.select({ id: t.orgGroups.id, orgId: t.orgGroups.orgId, slug: t.orgGroups.slug }).from(t.orgGroups)).map((g) => [`${g.orgId}:${g.slug}`, g.id]));
  const need = (m: Map<string, number>, k: string, what: string) => {
    const v = m.get(k);
    if (v === undefined) throw new Error(`demo cohort: unknown ${what} "${k}" (seed the taxonomy and firms first)`);
    return v;
  };
  const nowYear = opts.nowYear ?? 2026;
  const rng = mulberry32((opts.seed ?? 2026) * 31 + schoolIndex * 7);
  const pickN = <T>(items: readonly T[], k: number) => [...items].sort(() => rng() - 0.5).slice(0, k);
  const date = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}-${String(1 + Math.floor(rng() * 27)).padStart(2, "0")}`;
  const now = new Date(`${nowYear}-06-01T00:00:00Z`);
  const demoTracks = DEMO_PATHS.map((p) => need(tracks, p.track, "track"));
  const email = (i: number) => `${emailPrefix(schoolIndex)}${String(i).padStart(4, "0")}@${DEMO_EMAIL_DOMAIN}`;

  // Users and profiles.
  const userIds = new Map<number, string>();
  await chunked(careers.map((_, i) => i), 500, async (c) => {
    const rows = await db.insert(t.users).values(c.map((i) => ({ email: email(i), emailType: "edu" as const, verifiedAt: now, attested13PlusAt: now, attestedAdultOrEnrolledAt: now }))).returning({ id: t.users.id, email: t.users.email });
    for (const r of rows) userIds.set(Number(r.email.slice(emailPrefix(schoolIndex).length, emailPrefix(schoolIndex).length + 4)), r.id);
  });
  const profileIds = new Map<number, number>();
  await chunked(careers.map((_, i) => i), 500, async (c) => {
    const rows = await db
      .insert(t.profiles)
      .values(c.map((i) => ({ userId: userIds.get(i)!, schoolId, gradYear: careers[i].gradYear, degreeLevel: "bachelors" as const, majorCip2: careers[i].major, gpaBand: GPA_BANDS[careers[i].gpaIdx], interests: careers[i].interests, isSynthetic: true, verifiedAt: now })))
      .returning({ id: t.profiles.id, userId: t.profiles.userId });
    const byUser = new Map(rows.map((r) => [r.userId, r.id]));
    for (const i of c) profileIds.set(i, byUser.get(userIds.get(i)!)!);
  });

  // Every job and degree, in order. A person never starts two in the same year, so (profile, start) is a key.
  const special: Record<string, Band> = { "public-interest-attorney": "60-100k", "law-clerk": "60-100k", prosecutor: "60-100k", teacher: "<60k", tutor: "<60k", "resident-physician": "60-100k", physician: "200-300k", founder: "60-100k" };
  const posRows: (typeof t.positions.$inferInsert)[] = [];
  careers.forEach((c, i) => {
    let city: string | null = null;
    c.stints.forEach((s, k) => {
      const f = FIELDS[s.field];
      city = k === 0 ? (rng() < 0.25 ? school.city : weighted(rng, c.path.cities)) : rng() < 0.6 && city ? city : weighted(rng, c.path.cities);
      const orgId = need(orgs, s.org, "org");
      posRows.push({
        profileId: profileIds.get(i)!, orgId, orgGroupId: s.group ? (groups.get(`${orgId}:${s.group}`) ?? null) : null, roleId: need(roles, s.role, "role"),
        startYear: s.start, endYear: s.end, satisfaction: s.sat, compBand: special[s.role] ?? f.comp[s.years || s.start - c.gradYear >= 3 ? 1 : 0], hoursBand: f.hours, cityId: cities.get(city) ?? null,
      });
    });
  });
  const posId = new Map<string, number>();
  await chunked(posRows, 400, async (c) => {
    for (const r of await db.insert(t.positions).values(c).returning({ id: t.positions.id, profileId: t.positions.profileId, startYear: t.positions.startYear })) posId.set(`${r.profileId}:${r.startYear}`, r.id);
  });
  const stintId = (i: number, k: number) => {
    const s = careers[i].stints[k];
    return s ? (posId.get(`${profileIds.get(i)}:${s.start}`) ?? null) : null;
  };

  // Every recruiting attempt, what people first set out to do (and, if unhappy now, what they want next),
  // offers, and a check-in on the current job.
  const attempts: (typeof t.attempts.$inferInsert)[] = [];
  const intentions: (typeof t.intentions.$inferInsert)[] = [];
  const offers: (typeof t.offers.$inferInsert)[] = [];
  const checkins: (typeof t.checkins.$inferInsert)[] = [];
  careers.forEach((c, i) => {
    const profileId = profileIds.get(i)!;
    const seen = new Set<string>();
    for (const tr of c.tries) {
      if (seen.has(`${tr.track}:${tr.cycle}`)) continue;
      seen.add(`${tr.track}:${tr.cycle}`);
      attempts.push({ profileId, trackId: need(tracks, tr.track, "track"), cycleYear: tr.cycle, stageReached: tr.stage as never, outcome: tr.outcome, nextPositionId: stintId(i, tr.next) });
    }
    intentions.push({ profileId, trackId: need(tracks, rng() < 0.25 ? c.path.from : c.path.track, "track"), kind: "original", asOfYear: c.gradYear - 4 });
    const cur = c.stints[c.stints.length - 1];
    if (cur.sat <= 2 && rng() < 0.4) intentions.push({ profileId, trackId: c.gotA ? demoTracks[Math.floor(rng() * demoTracks.length)] : need(tracks, c.path.track, "track"), kind: "current", asOfYear: nowYear });
    for (const tr of c.tries) {
      const s = c.stints[tr.next];
      if (!s) continue;
      const decided = `${tr.cycle}-${String((tr.track === c.path.track ? c.path.season[c.path.season.length - 1] : 4)).padStart(2, "0")}`;
      const trackId = need(tracks, tr.track, "track");
      const sComp = posRows[posRows.findIndex((p) => p.profileId === profileId && p.startYear === s.start)]?.compBand ?? null;
      if (tr.outcome === "offer_accepted") {
        offers.push({ profileId, orgId: need(orgs, s.org, "org"), roleId: need(roles, s.role, "role"), trackId, cycleYear: tr.cycle, compBand: sComp, decision: "accepted", reasons: pickN(["exit_opportunities", "brand", "learning", "people", "long_term_goal", "pay"], 2), decidedMonth: decided });
        if (rng() < 0.25 && tr.track === c.path.track) {
          const [, alt] = weighted(rng, c.path.noOffer.map((x) => [[x[0], x[1]] as [string, string], x[2]]));
          offers.push({ profileId, orgId: need(orgs, alt, "org"), trackId, cycleYear: tr.cycle, decision: "declined", reasons: pickN(["exit_opportunities", "brand", "pay", "learning", "long_term_goal"], 2), decidedMonth: decided });
        }
      } else if (tr.outcome === "offer_declined") {
        offers.push({ profileId, orgId: need(orgs, c.path.offer.orgs[Math.floor(rng() * c.path.offer.orgs.length)], "org"), trackId, cycleYear: tr.cycle, decision: "declined", reasons: pickN(["work_life", "people", "location", "long_term_goal", "team"], 2), decidedMonth: decided });
        offers.push({ profileId, orgId: need(orgs, s.org, "org"), roleId: need(roles, s.role, "role"), cycleYear: tr.cycle, compBand: sComp, decision: "accepted", reasons: pickN(["work_life", "people", "location", "long_term_goal"], 2), decidedMonth: decided });
      } else if (tr.next === 0 && rng() < 0.7) {
        offers.push({ profileId, orgId: need(orgs, s.org, "org"), roleId: need(roles, s.role, "role"), cycleYear: tr.cycle, compBand: sComp, decision: "accepted", reasons: pickN(["only_offer", "timing", "learning", "location", "pay"], 2), decidedMonth: decided });
      }
    }
    if (rng() < 0.8) {
      const again = weighted(rng, (cur.sat >= 4 ? [["yes", 0.75], ["unsure", 0.2], ["no", 0.05]] : cur.sat === 3 ? [["yes", 0.35], ["unsure", 0.45], ["no", 0.2]] : [["yes", 0.1], ["unsure", 0.35], ["no", 0.55]]) as [string, number][]);
      const hours = FIELDS[cur.field].hours;
      checkins.push({
        profileId, positionId: stintId(i, c.stints.length - 1)!, recordedMonth: `${nowYear}-0${1 + Math.floor(rng() * 5)}`, chooseAgain: again,
        expectations: Math.max(-2, Math.min(2, Math.round(cur.sat - 3 + (rng() - 0.5)))), compSatisfaction: Math.max(1, Math.min(5, cur.sat + Math.round((rng() - 0.5) * 2))),
        workLife: hours === "70-85" ? 1 + Math.floor(rng() * 3) : hours === "55-70" ? 2 + Math.floor(rng() * 3) : 3 + Math.floor(rng() * 3), growth: Math.max(1, Math.min(5, cur.sat + Math.round((rng() - 0.5) * 2))),
        leaveIntent: weighted(rng, (cur.sat >= 4 ? [["staying", 0.6], ["open", 0.3], ["within_year", 0.08], ["leaving", 0.02]] : cur.sat === 3 ? [["staying", 0.3], ["open", 0.45], ["within_year", 0.2], ["leaving", 0.05]] : [["staying", 0.1], ["open", 0.25], ["within_year", 0.4], ["leaving", 0.25]]) as [string, number][]),
        altTrackId: again === "yes" ? null : c.gotA ? demoTracks[Math.floor(rng() * demoTracks.length)] : need(tracks, c.path.track, "track"),
      });
    }
  });
  await chunked(attempts, 500, (c) => db.insert(t.attempts).values(c));
  await chunked(intentions, 500, (c) => db.insert(t.intentions).values(c));
  await chunked(offers, 500, (c) => db.insert(t.offers).values(c));
  await chunked(checkins, 500, (c) => db.insert(t.checkins).values(c));

  // Application trackers for recent recruiting attempts: every firm applied to, how far each got, coffee chats.
  type App = { row: typeof t.applications.$inferInsert; stages: string[]; m: number; cycle: number; chat: boolean; ref: boolean };
  const apps: App[] = [];
  careers.forEach((c, i) => {
    c.tries.forEach((tr, n) => {
      if (tr.cycle < nowYear - 4 || rng() >= 0.35) return;
      const own = tr.track === c.path.track ? [...c.path.offer.orgs, ...c.path.noOffer.map((x) => x[1])] : TRACK_POOL[tr.track] ? POOLS[TRACK_POOL[tr.track]] : null;
      if (!own) return;
      const pool = own.map((o) => need(orgs, o, "org"));
      const season = tr.track === c.path.track ? c.path.season : [8, 9, 10];
      const landed = c.stints[tr.next];
      const count = 5 + Math.floor(rng() * 10);
      for (let k = 0; k < count; k++) {
        const orgId = k === 0 && landed ? need(orgs, landed.org, "org") : pool[Math.floor(rng() * pool.length)];
        const m = season[Math.floor(rng() * season.length)];
        const r2 = rng();
        const finalStage = k === 0 ? (tr.outcome === "offer_accepted" ? "accepted" : tr.stage === "final_round" ? "final_round" : "rejected") : r2 < 0.45 ? "rejected" : r2 < 0.65 ? "applied" : r2 < 0.8 ? "first_round" : r2 < 0.9 ? "final_round" : "withdrawn";
        const path = ["applied", ...(finalStage === "rejected" && rng() < 0.4 ? ["first_round"] : []), ...(["first_round", "final_round"].includes(finalStage) ? ["first_round"] : []), ...(finalStage === "final_round" ? ["final_round"] : []), ...(finalStage === "accepted" ? ["first_round", "final_round", "offer"] : []), finalStage];
        apps.push({
          row: { userId: userIds.get(i)!, orgId, orgName: `demo:${email(i)}:${n}:${k}`, trackId: need(tracks, tr.track, "track"), cycleYear: tr.cycle, stage: finalStage as never, referral: rng() < 0.25, appliedOn: date(tr.cycle, m), stageOn: date(tr.cycle, Math.min(12, m + 1)) },
          stages: [...new Set(path)], m, cycle: tr.cycle, chat: rng() < 0.35, ref: rng() < 0.3,
        });
      }
    });
  });
  const appIds = new Map<string, number>();
  await chunked(apps, 500, async (c) => {
    for (const r of await db.insert(t.applications).values(c.map((a) => a.row)).returning({ id: t.applications.id, orgName: t.applications.orgName })) appIds.set(r.orgName!, r.id);
  });
  const events = apps.flatMap((a) => a.stages.map((stage, e) => ({ applicationId: appIds.get(a.row.orgName!)!, stage: stage as never, occurredOn: date(a.cycle, Math.min(12, a.m + e)) })));
  await chunked(events, 1000, (c) => db.insert(t.applicationEvents).values(c));
  const chats = apps.filter((a) => a.chat).map((a) => ({ userId: a.row.userId, orgId: a.row.orgId!, applicationId: appIds.get(a.row.orgName!)!, kind: "coffee_chat", occurredOn: date(a.cycle, Math.max(1, a.m - 1)), ledToReferral: a.ref }));
  await chunked(chats, 1000, (c) => db.insert(t.conversations).values(c));
  // Tracker rows carry the firm's real name (owner-only data; these owners aren't real people).
  await db.execute(sql`update applications a set org_name = o.name from orgs o where o.id = a.org_id and a.org_name like ${"demo:" + emailPrefix(schoolIndex) + "%"}`);
  return careers.length;
}

/** Removes every made-up person: this demo cohort and any dev fixtures (cascades take their rows). */
export async function deleteDemoBatch(db: Db, batch = 2000): Promise<number> {
  const rows = await db.execute(sql`
    delete from users where id in (
      select id from users where email like ${"%@" + DEMO_EMAIL_DOMAIN} or id in (select user_id from profiles where is_synthetic)
      limit ${batch}
    ) returning id`);
  return rowsOf(rows).length;
}

/** How many made-up people are in this database. */
export async function countDemo(db: Db): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(t.profiles).where(sql`${t.profiles.isSynthetic}`);
  return Number(r?.n ?? 0);
}
