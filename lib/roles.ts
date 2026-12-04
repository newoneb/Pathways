// Rule-based matching for job titles and new employers (D-055). Typed titles that the directory
// doesn't match closely ("Co-Founder & Lead Engineer", "Analyst, Credit Investments", "Managing Director")
// map to a role by keywords and, for generic seniority titles, by the kind of employer. Employers that
// aren't in the directory get a type from the data provider's industry label or from their name.

import type { OrgType } from "./taxonomy";

/** 1 analyst/intern · 2 associate · 3 senior associate/manager · 4 VP/director/principal/head · 5 MD/partner. */
function level(t: string): number | null {
  if (/managing director|\bmd\b|\bpartner\b/.test(t)) return 5;
  if (/vice president|\bvp\b|\bsvp\b|\bevp\b|principal|director|head of|\bhead\b/.test(t)) return 4;
  if (/senior associate|senior manager|\bmanager\b/.test(t)) return 3;
  if (/associate/.test(t)) return 2;
  if (/analyst|intern|trainee/.test(t)) return 1;
  return null;
}

/** Seniority 1-5 read from a title, or null. */
export const roleLevel = (title: string) => level(title.toLowerCase());

/** Role slug for a typed title, or null when no rule applies. `orgType` is the employer's kind, when known. */
export function roleFromTitle(title: string, orgType: string | null): string | null {
  const t = title.toLowerCase().replace(/\s+/g, " ").trim();
  if (!t) return null;
  const lv = level(t);
  const ot = (orgType ?? "other") as OrgType;

  if (/\b(board member|board observer|board of directors|non[- ]?executive director|independent director|alternate director|special advisor)\b/.test(t)) return "board-member";
  if (/founding engineer/.test(t)) return "software-engineer";
  if (/\b(co-?founder|founder|founding partner|founding member)\b/.test(t)) return "founder";
  if (/chief executive|\bceo\b/.test(t)) return "chief-executive-officer";
  if (/chief financial|\bcfo\b/.test(t)) return "chief-financial-officer";
  if (/chief operating|chief operations|\bcoo\b/.test(t)) return "chief-operating-officer";
  if (/chief technology|\bcto\b/.test(t)) return "chief-technology-officer";
  if (/chief of staff/.test(t)) return "chief-of-staff";

  // Medicine and health care (before "engineer", "analyst" and "associate" rules that would misread them).
  if (/\b(resident physician|medical resident|residency|pgy-?\d|intern physician)\b/.test(t) || (/\bresident\b/.test(t) && ot === "health")) return "resident-physician";
  if (/surgeon/.test(t)) return "surgeon";
  if (/nurse practitioner|\bnp-c\b|\bfnp\b|\bcrnp\b/.test(t)) return "nurse-practitioner";
  if (/physician assistant|physician associate|\bpa-c\b/.test(t)) return "physician-assistant";
  if (/\b(physician|attending|hospitalist|doctor of medicine|medical doctor)\b/.test(t)) return "physician";
  if (/\b(registered nurse|nurse|\brn\b)\b/.test(t) || /^rn\b/.test(t)) return "registered-nurse";
  if (/\bdentist|\bdds\b|\bdmd\b/.test(t) && !/student/.test(t)) return "dentist";
  if (/pharmacist|\bpharmd\b/.test(t) && !/student/.test(t)) return "pharmacist";
  if (/physical therapist|\bdpt\b/.test(t)) return "physical-therapist";
  if (/\bemt\b|emergency medical tech|paramedic/.test(t)) return "emergency-medical-technician";
  if (/\bscribe\b/.test(t)) return "medical-scribe";
  if (/clinical research (coordinator|associate|assistant)|clinical trial (coordinator|associate)/.test(t)) return "clinical-research-coordinator";
  if (/epidemiolog/.test(t)) return "epidemiologist";
  if (/public health/.test(t)) return "public-health-analyst";
  if (/(hospital|health ?care|practice|clinic) (administrat|operations manager|manager)/.test(t)) return "healthcare-administrator";
  if (/pharmaceutical sales|medical sales|sales representative/.test(t) && ot === "pharma") return "pharmaceutical-sales-representative";
  if (/research associate|research assistant|lab(oratory)? (associate|technician)/.test(t) && ot === "pharma") return "biotech-research-associate";

  // Law (before generic "associate", "clerk" and "counsel").
  if (/law clerk|judicial clerk|clerkship|judicial intern/.test(t)) return "law-clerk";
  if (/prosecutor|district attorney|state's attorney|\bausa\b|assistant (united states|u\.?s\.?) attorney/.test(t)) return "prosecutor";
  if (/public defender|legal aid|staff attorney|equal justice|civil rights (attorney|lawyer)/.test(t) || (/attorney|lawyer/.test(t) && ot === "nonprofit")) return "public-interest-attorney";
  if (/in-?house|general counsel|corporate counsel|legal counsel/.test(t) && ot !== "law") return "in-house-counsel";
  if (/paralegal|legal assistant/.test(t)) return "paralegal";
  if (/compliance/.test(t)) return "compliance-analyst";
  if (/attorney|lawyer|\bcounsel\b|solicitor|barrister/.test(t)) return "associate-attorney";

  // Economic consulting, accounting and advisory (before the general consulting rule).
  if (/economic consult|economics consult|economic analyst/.test(t) || (/consult|analyst|associate|economist/.test(t) && ot === "econ")) {
    if (/economist/.test(t) || lv === 5) return lv === 5 ? "partner" : "economist";
    return lv === 1 || (!lv && /analyst/.test(t)) ? "economic-consulting-analyst" : lv === 2 ? "economic-consulting-associate" : "economic-consultant";
  }
  if (/\beconomist\b/.test(t)) return "economist";
  if (/forensic/.test(t)) return "forensic-accountant";
  if (/\btax\b/.test(t) && !/attorney|lawyer/.test(t)) return "tax-associate";
  if (/\baudit/.test(t)) return /senior|in-charge/.test(t) ? "audit-senior" : "audit-associate";
  if (/accountant|accounting (associate|analyst)|\bcpa\b/.test(t)) return /senior/.test(t) ? "senior-accountant" : "staff-accountant";
  if (/restructuring/.test(t) && ot !== "bank") return "restructuring-advisory-associate";
  if (/health ?care consult|life sciences consult|healthcare strategy/.test(t)) return "healthcare-consultant";
  if (/\b(technology|tech|it|digital|cloud|sap|erp|cyber(security)?) consult/.test(t)) return "technology-consultant";

  // Engineering and architecture disciplines (before the software rule, which reads any "engineer").
  if (/mechanical engineer/.test(t)) return "mechanical-engineer";
  if (/civil engineer|structural engineer|transportation engineer|geotechnical/.test(t)) return "civil-engineer";
  if (/electrical engineer|hardware (development |design )?engineer|electronics engineer|\basic\b|\bfpga\b|silicon/.test(t)) return "electrical-engineer";
  if (/manufacturing engineer|production engineer/.test(t)) return "manufacturing-engineer";
  if (/industrial engineer|quality engineer|reliability engineer/.test(t)) return "industrial-engineer";
  if (/chemical engineer|process engineer/.test(t)) return "chemical-engineer";
  if (/aerospace engineer|propulsion engineer|avionics/.test(t)) return "aerospace-engineer";
  if (/environmental engineer/.test(t)) return "environmental-engineer";
  if (/architectural designer|architectural (intern|assistant)|junior architect/.test(t)) return "architectural-designer";
  if (/\barchitect\b/.test(t) && !/software|solution|cloud|data|enterprise|system|security|technical|network|platform/.test(t)) return "architect";
  if (/(urban|city|regional|transportation) planner|planning (analyst|associate)/.test(t)) return "urban-planner";

  if (/product manag/.test(t)) return /associate/.test(t) ? "associate-product-manager" : "product-manager";
  if (/(product|ux|ui|interaction|visual) designer|\bux\b.*design/.test(t)) return "product-designer";
  if (/ux research|user research/.test(t)) return "ux-researcher";
  if (/graphic designer|graphic design/.test(t)) return "graphic-designer";
  if (/machine learning engineer|\bml engineer|\bai engineer|deep learning engineer/.test(t)) return "machine-learning-engineer";
  if (/data scien|machine learning/.test(t)) return "data-scientist";
  if (/data engineer|analytics engineer/.test(t)) return "data-engineer";
  if (/data analy|business intelligence|\bbi analyst/.test(t)) return "data-analyst";
  if (/security engineer|cyber ?security|information security|security analyst|penetration test/.test(t)) return "security-engineer";
  if (/solutions engineer|sales engineer|solutions consultant|forward deployed/.test(t)) return "solutions-engineer";
  if (/engineering manager|manager, engineering|head of engineering|vp,? engineering/.test(t)) return "engineering-manager";
  if (/(software|engineer|developer)/.test(t) && !/business development|real estate|property/.test(t) && (ot !== "real_estate" || /software|engineer/.test(t))) return /senior|staff|lead|principal/.test(t) ? "senior-software-engineer" : "software-engineer";

  if (/quant/.test(t)) return /trad/.test(t) ? "quantitative-trader" : "quantitative-researcher";
  if (/private credit|credit invest|debt strateg|direct lending|special situations/.test(t)) return "credit-investment-analyst";
  if (/investment bank|\bm&a\b|mergers|leveraged finance|\bdcm\b|\becm\b|restructuring/.test(t) || (/capital markets/.test(t) && (ot === "bank" || ot === "other"))) {
    return lv === 5 || lv === 4 ? (lv === 5 ? "investment-banking-managing-director" : "investment-banking-vice-president") : lv === 2 || lv === 3 || /banker/.test(t) ? "investment-banking-associate" : "investment-banking-analyst";
  }
  if (/equity research/.test(t)) return "equity-research-associate";
  if (/portfolio manager/.test(t)) return "portfolio-manager";
  if (/economic research|research assistant.*(federal reserve|fed\b|economics)|(federal reserve|fed\b).*research/.test(t)) return "economic-research-assistant";
  if (/research analyst/.test(t)) return ot === "hf" ? "hedge-fund-analyst" : ot === "bank" ? "equity-research-associate" : "research-analyst";
  if (/financial advisor|financial planner|financial consultant/.test(t)) return "financial-advisor";
  if (/wealth|private client/.test(t)) return "wealth-management-analyst";
  if (/\bactuary\b|actuarial (associate|fellow)|\bfsa\b|\basa\b/.test(t) && !/analyst|intern/.test(t)) return "actuary";
  if (/actuar/.test(t)) return "actuarial-analyst";
  if (/underwrit/.test(t)) return "underwriter";
  if (/\brisk\b/.test(t) && /analyst|associate|manager|specialist/.test(t)) return "risk-analyst";

  // Real estate.
  if (/leasing/.test(t)) return "leasing-associate";
  if (/apprais/.test(t)) return "appraiser";
  if (/property manag/.test(t)) return "property-manager";
  if (/realtor|real estate (agent|salesperson)/.test(t)) return "real-estate-agent";
  if (/broker/.test(t) && !/insurance/.test(t) && (ot === "real_estate" || /real estate|commercial|investment sales|capital markets/.test(t))) return "real-estate-broker";
  if (/\bdevelop(ment|er)\b/.test(t) && !/corporate development|business development|software/.test(t) && (ot === "real_estate" || /real estate/.test(t))) return (lv ?? 1) >= 3 ? "real-estate-development-manager" : "real-estate-development-associate";
  if (/asset manag/.test(t) && ot === "real_estate") return "real-estate-asset-manager";

  if (/corporate development|corp dev/.test(t)) return "corporate-development-associate";
  if (/financial analyst|finance analyst|fp&a|financial planning/.test(t)) return "financial-analyst";
  if (/corporate finance|corp fin/.test(t) && ot === "bank") return lv === 5 ? "investment-banking-managing-director" : lv === 4 ? "investment-banking-vice-president" : lv && lv >= 2 ? "investment-banking-associate" : "investment-banking-analyst";
  if (/corporate finance|corp fin|finance manager|head of finance|controller|treasur/.test(t)) return "corporate-finance-manager";
  if (/rotational|leadership development program|\bldp\b|development program/.test(t)) return "rotational-program-associate";
  if (/consult/.test(t)) {
    if (ot === "consulting" && lv === 5) return "consulting-partner";
    if (/manager/.test(t)) return "engagement-manager";
    return lv === 1 && !/senior/.test(t) ? "consulting-business-analyst" : "management-consultant";
  }
  if (/project manager|program manager/.test(t) && ot !== "nonprofit") return "project-manager";
  if (/supply chain|logistics|procurement|purchasing|sourcing analyst|demand plan/.test(t)) return "supply-chain-analyst";
  if (/operations analyst|operations research/.test(t)) return "operations-analyst";
  if (/human resources|\bhr\b|people (operations|partner)|talent management/.test(t)) return "human-resources-associate";
  if (/recruit|talent acquisition|sourcer/.test(t)) return "recruiter";
  if (/strateg|bizops|business operations|operations/.test(t)) return (lv ?? 0) >= 3 ? "strategy-and-operations-lead" : "strategy-and-operations";
  if (/real estate|acquisitions/.test(t)) return ot === "real_estate" && /asset manag/.test(t) ? "real-estate-asset-manager" : (lv ?? 1) >= 2 ? "real-estate-associate" : "real-estate-analyst";
  if (/energy analyst|energy (associate|consultant)|power (analyst|markets)|renewable|clean energy/.test(t)) return "energy-analyst";
  if (/sustainab|\besg\b|climate/.test(t) && !/policy/.test(t)) return "sustainability-analyst";
  if (/brand manag/.test(t)) return /assistant|associate/.test(t) ? "assistant-brand-manager" : "brand-manager";

  // Media, communications and sports.
  if (/public relations|\bpr (associate|assistant|coordinator|manager)/.test(t)) return "public-relations-associate";
  if (/social media/.test(t)) return "social-media-manager";
  if (/communications/.test(t)) return "communications-associate";
  if (/journalist|reporter|correspondent|news (writer|assistant)|staff writer/.test(t)) return "journalist";
  if (/\beditor\b|editorial (assistant|associate)/.test(t)) return "editor";
  if (/production assistant|\bproduction coordinator/.test(t)) return "production-assistant";
  if (/\bproducer\b/.test(t)) return "producer";
  if (/agent(s)? assistant|assistant to (an )?agent|agency assistant|talent (agency|agent)|mailroom/.test(t)) return "talent-agency-assistant";
  if (/\bsports?\b/.test(t) && /analyst|associate|coordinator|operations|partnerships|business/.test(t)) return "sports-business-associate";

  if (/marketing|brand/.test(t)) return "marketing-associate";
  if (/account executive/.test(t)) return "account-executive";
  if (/sales development|business development rep|\bsdr\b|\bbdr\b/.test(t)) return "sales-development-representative";
  if (/business development/.test(t) && ot !== "nonprofit") return "business-development-associate";
  if (/\bsales\b/.test(t)) return "sales-associate";

  // Government, policy, nonprofits and the military.
  if (/foreign service|diplomat/.test(t)) return "foreign-service-officer";
  if (/legislative|congressional|staff assistant.*(senat|congress|house)|(senat|congress).*staff/.test(t)) return "legislative-aide";
  if (/intelligence analyst|all-source analyst|intelligence officer/.test(t)) return "intelligence-analyst";
  if (/\b(army|navy|naval|marine corps|air force|space force|coast guard|military|platoon|ensign|lieutenant|commissioned officer)\b/.test(t)) return "military-officer";
  if (/budget analyst/.test(t)) return "budget-analyst";
  if (/campaign|field organizer/.test(t)) return "campaign-staffer";
  if (/community organiz/.test(t)) return "community-organizer";
  if (/fundrais|advancement|grants? (associate|manager)/.test(t) || (/development (associate|officer|coordinator|manager)/.test(t) && ot === "nonprofit")) return "fundraising-associate";
  if (/program (associate|coordinator|officer|manager|assistant)/.test(t)) return "program-associate";
  if (/policy/.test(t)) return "policy-analyst";

  // Research and education.
  if (/post-?doc/.test(t)) return "postdoctoral-researcher";
  if (/assistant professor/.test(t)) return "assistant-professor";
  if (/professor|lecturer/.test(t)) return "professor";
  if (/research scientist|scientist/.test(t)) return "research-scientist";
  if (/lab(oratory)? tech/.test(t)) return "lab-technician";
  if (/research assistant/.test(t)) return "research-assistant";
  if (/\btutor\b/.test(t)) return "tutor";
  if (/teacher|teaching fellow|corps member/.test(t)) return "teacher";

  // Generic seniority titles take their meaning from the kind of employer.
  if (lv === null) return null;
  const investing = /invest/.test(t);
  switch (ot) {
    case "bank":
      return lv === 1 ? "investment-banking-analyst" : lv <= 3 ? "investment-banking-associate" : lv === 4 && /vice president|\bvp\b/.test(t) ? "investment-banking-vice-president" : "investment-banking-managing-director";
    case "pe":
      return lv === 1 ? "private-equity-analyst" : lv === 2 ? "private-equity-associate" : lv === 3 ? "private-equity-senior-associate" : lv === 4 ? (/vice president|\bvp\b/.test(t) ? "private-equity-vice-president" : "private-equity-principal") : "private-equity-partner";
    case "vc":
      return lv === 1 ? "venture-capital-analyst" : lv <= 4 ? "venture-capital-associate" : "venture-capital-partner";
    case "hf":
      return lv <= 3 ? "hedge-fund-analyst" : "portfolio-manager";
    case "asset_mgmt":
      return lv <= 2 ? (lv === 1 ? "asset-management-analyst" : "investment-analyst") : lv === 5 ? "partner" : "portfolio-manager";
    case "consulting":
      return lv === 1 ? "consulting-business-analyst" : lv === 2 ? "management-consultant" : lv === 3 ? "engagement-manager" : "consulting-partner";
    case "law":
      return lv === 1 ? "paralegal" : lv <= 3 ? "associate-attorney" : "partner";
    case "accounting":
      return lv <= 2 ? "audit-associate" : lv === 3 ? "audit-senior" : lv === 4 ? "director" : "partner";
    case "real_estate":
      return lv === 1 ? "real-estate-analyst" : lv <= 3 ? "real-estate-associate" : lv === 4 ? (/vice president|\bvp\b/.test(t) ? "vice-president" : "director") : "managing-director";
    default:
      if (investing && lv <= 2) return "investment-analyst";
      if (lv === 3 && /manager/.test(t)) return "project-manager";
      return lv === 1 ? "analyst" : lv <= 3 ? "associate" : lv === 4 ? (/vice president|\bvp\b/.test(t) ? "vice-president" : "director") : /partner/.test(t) ? "partner" : "managing-director";
  }
}

/** Employer type from the data provider's industry label (enrichment imports), or null. */
export function orgTypeFromIndustry(industry: string | null | undefined, name: string): OrgType | null {
  const i = (industry ?? "").toLowerCase();
  if (!i) return null;
  if (/venture capital/.test(i) && /private equity/.test(i)) return /ventur|angel|seed|foundry|\bvc\b/i.test(name) ? "vc" : "pe";
  if (/venture capital/.test(i)) return "vc";
  if (/private equity/.test(i)) return "pe";
  if (/investment banking|^banking|capital markets/.test(i)) return "bank";
  if (/hedge fund/.test(i)) return "hf";
  if (/investment management|asset management|wealth management/.test(i)) return /capital management|partners/i.test(name) ? "hf" : "asset_mgmt";
  if (/insurance/.test(i)) return "insurance";
  if (/real estate|leasing non-?residential|construction/.test(i)) return /construct/.test(i) ? "engineering" : "real_estate";
  if (/law practice|legal services/.test(i)) return "law";
  if (/accounting/.test(i)) return "accounting";
  if (/hospital|health ?care|medical practice|mental health|wellness/.test(i)) return "health";
  if (/pharmaceutical|biotechnology|medical (device|equipment)/.test(i)) return "pharma";
  if (/management consulting|business consulting|it services and it consulting/.test(i)) return /economic/i.test(name) ? "econ" : "consulting";
  if (/architecture|civil engineering|engineering services/.test(i)) return "engineering";
  if (/oil|gas|energy|utilities|renewable|power generation|mining/.test(i)) return "energy";
  if (/newspaper|broadcast|media|entertainment|publishing|movies|music|spectator sports|sports|advertising|public relations/.test(i)) return "media";
  if (/software|internet|information technology|computer|technology|semiconductor/.test(i)) return /startup|labs?\b/i.test(name) ? "startup" : "tech";
  if (/higher education|education|primary|secondary|research/.test(i)) return /research/.test(i) && !/education/.test(i) ? "nonprofit" : "school";
  if (/non-?profit|philanthropy|religious|civic|think tanks/.test(i)) return "nonprofit";
  if (/government|legislative|public policy|military|judiciary|armed forces|law enforcement/.test(i)) return "gov";
  if (/financial services/.test(i)) return orgTypeFromName(name);
  return "corp";
}

/** Employer type guessed from its name; "other" when the name says nothing reliable. */
export function orgTypeFromName(name: string): OrgType {
  const n = name.toLowerCase();
  if (/acquisition corp|acquisition co\b/.test(n)) return "corp"; // SPACs
  if (/\b(hospital|medical center|health system|healthcare system|health care system|clinic|children's|medicine\b|health\b)/.test(n) && !/insurance|capital|partners|ventures|health plan|blue cross|blue shield/.test(n)) return "health";
  if (/\bbank\b|bancorp|securities|investment bank|alex\.? brown|morgan grenfell|capital markets\b/.test(n)) return "bank";
  if (/\bventures?\b|\bvc\b|\bangels?\b/.test(n)) return "vc";
  if (/private equity|equity partners|buyout/.test(n)) return "pe";
  if (/asset management|investment management|investment counsel|wealth management|investment office/.test(n)) return "asset_mgmt";
  if (/capital management|hedge fund/.test(n)) return "hf";
  if (/insurance|assurance|reinsurance|mutual life|\blife insurance\b|blue cross|blue shield|health plan/.test(n)) return "insurance";
  if (/realty|real estate|properties|property group|\breit\b|development (group|company|partners)|developers?\b|residential|homes\b/.test(n)) return "real_estate";
  if (/law firm|law office|\blaw group\b|attorneys|lawyers|\blegal\b/.test(n) || (/\bllp\b/.test(n) && !/cpa|accounting|consult|advis|capital|\btax\b|audit|partners/.test(n))) return "law";
  if (/\bcpas?\b|accounting|accountants/.test(n)) return "accounting";
  if (/economic|economics/.test(n) && /consult|group|associates|partners|inc|llc/.test(n)) return "econ";
  if (/pharma|therapeutics|biotech|bioscience|biosciences|biologics|\bbio\b|genomics|medical devices?|diagnostics|biopharma/.test(n)) return "pharma";
  if (/consult/.test(n)) return "consulting";
  if (/architects?\b|architecture|engineers\b|engineering\b|construction|builders\b/.test(n)) return "engineering";
  if (/energy|power\b|solar|wind\b|petroleum|\boil\b|utilit/.test(n)) return "energy";
  if (/media|studios?\b|pictures|entertainment|records\b|publishing|news\b|magazine|broadcasting|sports\b/.test(n)) return "media";
  if (/universit|college|\bschool\b|institute of|academy\b/.test(n)) return "school";
  if (/foundation|non-?profit|charity|\bsociety\b/.test(n)) return "nonprofit";
  if (/government|ministry|department of|\bsenate\b|congress|city of|county of|\bstate of\b/.test(n)) return "gov";
  if (/technologies|software|\blabs\b|\.ai\b|\bai\b|\.io\b|systems\b|robotics|semiconductors?\b|quantum|analytics\b|cyber/.test(n)) return "tech";
  if (/\b(inc|corp|corporation|llc|ltd|limited|company|urgent care)\b/.test(n)) return "corp";
  return "other";
}

/** "Cowen Inc." and "Cowen", or "Evercore Partners" and "Evercore", are the same employer. */
export function orgKey(name: string): string {
  let k = name.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[.,]/g, " ").replace(/&/g, " and ").replace(/\s+/g, " ").trim();
  for (let i = 0; i < 3; i++) k = k.replace(/\s+(inc|llc|ltd|limited|corp|corporation|co|company|plc|lp|llp|l p|partners|group|holdings|and co)$/, "").trim();
  return k.replace(/^the\s+/, "");
}
