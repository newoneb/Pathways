// Rule-based matching for job titles and new employers (D-055). Typed titles that the directory
// doesn't match closely ("Co-Founder & Lead Engineer", "Analyst, Credit Investments", "Managing Director")
// map to a role by keywords and, for generic seniority titles, by the kind of employer. Employers that
// aren't in the directory get a type from the data provider's industry label or from their name.

type OrgType = "bank" | "consulting" | "pe" | "hf" | "vc" | "corp" | "startup" | "gov" | "nonprofit" | "school" | "other";

/** 1 analyst/intern · 2 associate · 3 senior associate/manager · 4 VP/director/principal/head · 5 MD/partner. */
function level(t: string): number | null {
  if (/managing director|\bmd\b|\bpartner\b/.test(t)) return 5;
  if (/vice president|\bvp\b|\bsvp\b|\bevp\b|principal|director|head of|\bhead\b/.test(t)) return 4;
  if (/senior associate|senior manager|\bmanager\b/.test(t)) return 3;
  if (/associate/.test(t)) return 2;
  if (/analyst|intern|trainee/.test(t)) return 1;
  return null;
}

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
  if (/product manag/.test(t)) return /associate/.test(t) ? "associate-product-manager" : "product-manager";
  if (/data scien|machine learning/.test(t)) return "data-scientist";
  if (/data analy/.test(t)) return "data-analyst";
  if (/(software|engineer|developer)/.test(t) && !/business development|sales engineer/.test(t)) return /senior|staff|lead|principal/.test(t) ? "senior-software-engineer" : "software-engineer";
  if (/quant/.test(t)) return /trad/.test(t) ? "quantitative-trader" : "quantitative-researcher";
  if (/private credit|credit invest|debt strateg|direct lending|special situations/.test(t)) return "credit-investment-analyst";
  if (/investment bank|\bm&a\b|mergers|leveraged finance|\bdcm\b|\becm\b/.test(t) || (/capital markets/.test(t) && (ot === "bank" || ot === "other"))) {
    return lv === 5 || lv === 4 ? (lv === 5 ? "investment-banking-managing-director" : "investment-banking-vice-president") : lv === 2 || lv === 3 || /banker/.test(t) ? "investment-banking-associate" : "investment-banking-analyst";
  }
  if (/equity research/.test(t)) return "equity-research-associate";
  if (/portfolio manager/.test(t)) return "portfolio-manager";
  if (/research analyst/.test(t)) return ot === "hf" ? "hedge-fund-analyst" : ot === "bank" ? "equity-research-associate" : "research-analyst";
  if (/wealth|private client|financial advisor/.test(t)) return "wealth-management-analyst";
  if (/actuar/.test(t)) return "actuarial-analyst";
  if (/corporate development|corp dev/.test(t)) return "corporate-development-associate";
  if (/financial analyst|finance analyst|fp&a|financial planning/.test(t)) return "financial-analyst";
  if (/corporate finance|corp fin/.test(t) && ot === "bank") return lv === 5 ? "investment-banking-managing-director" : lv === 4 ? "investment-banking-vice-president" : lv && lv >= 2 ? "investment-banking-associate" : "investment-banking-analyst";
  if (/corporate finance|corp fin|finance manager|head of finance|controller|treasur/.test(t)) return "corporate-finance-manager";
  if (/consult/.test(t)) {
    if (ot === "consulting" && lv === 5) return "consulting-partner";
    if (/manager/.test(t)) return "engagement-manager";
    return lv === 1 && !/senior/.test(t) ? "consulting-business-analyst" : "management-consultant";
  }
  if (/project manager|program manager/.test(t)) return "project-manager";
  if (/strateg|bizops|business operations|operations/.test(t)) return (lv ?? 0) >= 3 ? "strategy-and-operations-lead" : "strategy-and-operations";
  if (/real estate|acquisitions/.test(t)) return (lv ?? 1) >= 2 ? "real-estate-associate" : "real-estate-analyst";
  if (/marketing|brand/.test(t)) return "marketing-associate";
  if (/\bsales\b|account executive|business development/.test(t)) return "sales-associate";
  if (/policy/.test(t)) return "policy-analyst";
  if (/research assistant/.test(t)) return "research-assistant";
  if (/paralegal/.test(t)) return "paralegal";
  if (/attorney|lawyer|\bcounsel\b/.test(t)) return "associate-attorney";
  if (/teacher/.test(t)) return "teacher";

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
    case "consulting":
      return lv === 1 ? "consulting-business-analyst" : lv === 2 ? "management-consultant" : lv === 3 ? "engagement-manager" : "consulting-partner";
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
  if (/investment management|hedge fund/.test(i)) return "hf";
  if (/management consulting/.test(i)) return "consulting";
  if (/software|internet|information technology|computer/.test(i)) return "startup";
  if (/education/.test(i)) return "school";
  if (/non-?profit|philanthropy|religious|civic/.test(i)) return "nonprofit";
  if (/government|legislative|public policy|military|judiciary/.test(i)) return "gov";
  if (/financial services/.test(i)) return orgTypeFromName(name);
  return "corp";
}

/** Employer type guessed from its name; "other" when the name says nothing reliable. */
export function orgTypeFromName(name: string): OrgType {
  const n = name.toLowerCase();
  if (/acquisition corp|acquisition co\b/.test(n)) return "corp"; // SPACs
  if (/\bbank\b|bancorp|securities|investment bank|alex\.? brown|morgan grenfell|capital markets\b/.test(n)) return "bank";
  if (/\bventures?\b|\bvc\b|\bangels?\b/.test(n)) return "vc";
  if (/private equity|equity partners|buyout/.test(n)) return "pe";
  if (/capital management|asset management|investment management|hedge fund/.test(n)) return "hf";
  if (/consult/.test(n)) return "consulting";
  if (/universit|college|\bschool\b|institute of/.test(n)) return "school";
  if (/foundation|non-?profit|charity|\bsociety\b/.test(n)) return "nonprofit";
  if (/government|ministry|department of|\bsenate\b|congress|city of|county of|\bstate of\b/.test(n)) return "gov";
  if (/\b(inc|corp|corporation|llc|ltd|limited|company|technologies|labs|health|realty|real estate|properties|biotech|pharma|urgent care|clinic|hospital|medical)\b/.test(n)) return "corp";
  return "other";
}

/** "Cowen Inc." and "Cowen", or "Evercore Partners" and "Evercore", are the same employer. */
export function orgKey(name: string): string {
  let k = name.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[.,]/g, " ").replace(/&/g, " and ").replace(/\s+/g, " ").trim();
  for (let i = 0; i < 3; i++) k = k.replace(/\s+(inc|llc|ltd|limited|corp|corporation|co|company|plc|lp|llp|l p|partners|group|holdings|and co)$/, "").trim();
  return k.replace(/^the\s+/, "");
}
