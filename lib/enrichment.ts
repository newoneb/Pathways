// Enrichment import (D-050): career histories from a licensed enrichment provider (People Data Labs JSON),
// imported only for people who agreed. Names and profile URLs are shown to the admin during review and are
// never stored. Full-time roles become positions; internships become successful recruiting attempts
// (an IB summer analyst role means someone recruited for IB and got an offer); club and campus roles,
// and anything before college, are left out unless the admin ticks them. Student clubs become club
// memberships, matched to the club's page at their school or starting one; uploading the same export
// again recognises people already imported and only adds their clubs (D-070).
import * as t from "../db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { addClubToPath, cleanClubName, clubKey, matchClub } from "./clubs";
import type { Db } from "./db";
import { majorToCip, placeholderEmail } from "./records";
import { orgTypeFromIndustry } from "./roles";
import { trackFrom } from "./track-match";
import { search } from "./search";
import { saveSubmission, validateSubmission, type EntryMeta } from "./submit";
import { GPA_BANDS } from "./taxonomy";

type PdlExperience = { company: string | null; title: string | null; industry: string | null; start_date: string | null; end_date: string | null };
type PdlEducation = { school: string | null; degrees: string[]; majors: string[]; start_date: string | null; end_date: string | null };
type PdlProfile = { name?: string; linkedin_url?: string; experience?: PdlExperience[]; education?: PdlEducation[] };

export type ProposedJob = { i: number; org: string; title: string; start: number; end: number | null; kind: "job" | "internship" | "campus" | "program" | "before" | "side"; trackSlug: string | null; include: boolean; note: string; industry?: string | null; club?: string | null };
/** A student club found in someone's history, and the club's page at their school if it already has one. */
export type ProposedClub = { name: string; roles: string[]; match: { id: number; name: string; slug: string } | null };
/** Someone this export already brought in: the record, and anything on it that is really a club. */
export type AlreadyImported = { profileId: number; clubItems: string[] };
export type Proposed = {
  key: number; name: string; url: string | null; // admin review only, never stored
  schoolId: number | null; schoolLabel: string | null; schoolRaw: string | null;
  gradYear: number | null; degreeLevel: string; majorCip2: string | null; majorRaw: string | null; secondMajorCip2: string | null; majorsListed: string[];
  jobs: ProposedJob[]; warnings: string[];
  clubs: ProposedClub[]; already: AlreadyImported | null;
};
// fields: the admin's choice of recruiting field for an internship, by job index (overrides the proposal).
// clubs: club names to add (from the proposal or typed by the admin). mode "clubs" only adds clubs to the record
// this person was already imported as.
export type Decision = { key: number; consent: string; gpaBand: string; schoolId?: number | null; gradYear?: number | null; majorCip2?: string | null; secondMajorCip2?: string | null; degreeLevel?: string; include: number[]; fields?: Record<number, string>; clubs?: string[]; mode?: "new" | "clubs"; profileId?: number };

const year = (d: string | null | undefined) => (d && /^\d{4}/.test(d) ? Number(d.slice(0, 4)) : null);
/** "2025-06" → a month count, so "before college" can tell June from September. A bare year uses `month`. */
const ym = (d: string | null | undefined, month: number) => {
  const y = year(d);
  if (y === null) return null;
  const m = d && /^\d{4}-(\d{2})/.test(d) ? Number(d.slice(5, 7)) : month;
  return y * 12 + (m - 1);
};
const NOT_COLLEGE = /high school|\bschool$|academy|yeshiv|program\b|programme|scholars|lyceum|baccalaureate|training|summer|global youth|launchx|ja worldwide|\bsar\b|ramaz|collegiate school|torahtech|machon|mesivta|tikvah|seo \(|greenwood project/i;
const CAMPUS_ORG = /tamid|gotham chi|fershman|yavneh|pi beta phi|fraternity|sorority|undergraduate|student|club|society|investment fund|venture fund|clean energy group|hues|uchicago bold|institute of politics|campus/i;
const CAMPUS_TITLE = /^(member|fund member|president|vice president|board|board member|chapter president|head of|director of|project manager|consultant|fund analyst|research analyst|social co-chair|conferences team|writer)/i;
// Provider glitches that show up as "schools" (a company listed as a degree-granting institution).
const NOT_A_SCHOOL = /\b(inc|llc|ltd|plc|gmbh|corp|corporation|company|group)\b\.?\s*$|^mondosoft$/i;
// Programs, scholarships and mentorships are not offers.
const PROGRAM = /participant|mentorship|scholar\b|online scholar|insight (day|week|program)|spring week|\bfellow\b|accelerator member|^member$|\bdelegate\b|\bcandidate\b|^(?!.*(board|technical staff)).*\bmember\b/i;
// Volunteering, judging, mentoring, tutoring and summer-camp jobs aren't career steps.
const SIDE_ROLE = /\b(volunteer|judge|juror|mentor|teaching assistant|tutor|ambassador|counsel?lor)\b/i;
const CAMP_ORG = /\bcamp\b/i;
const INTERN = /\b(intern|internship|extern|mba|summer analyst|summer associate|winter analyst|winter .* analyst|sophomore .* analyst|summer \d{4}|incoming \d{4}|trainee|student)\b/i;

// Student clubs (D-070): groups known by name anywhere, or a club-type name tied to the person's campus. Research
// centers, institutes, labs and companies at a university are jobs, not clubs.
const CLUB_BRAND = /\btamid\b|gotham chi|fershman|yavneh of|pi beta phi|\bfraternity\b|\bsorority\b|\bhillel\b|\bchabad\b|aiesec|net impact|model (un|united nations)|student government|students'? union|mock trial|debate (team|society|union)|\bhues\b|uchicago bold/i;
const CLUB_WORD = /\b(club|society|organi[sz]ation|association|group|fund|journal|review|magazine|consulting|council|union|league|chapter|ventures?|investments?)\b/i;
const CAMPUS_WORD = /\b(undergraduate|student|students|campus|collegiate|uchicago)\b|universit|college|\bat (ut|uc)\b/i;
const NOT_CLUB = /\b(institute|center|centre|lab|laboratory|school of|medicine|hospital|press|office|department|museum|library|project on|initiative|foundation|alumni|booth|kennedy school|athletics|living|housing)\b|\b(inc|llc|l\.?p|ltd|corp|co|company|partners|holdings|management|plc)\.?\s*$/i;
const SCHOOL_FILLER = new Set(["university", "college", "of", "the", "at", "and", "institute", "technology", "state", "school", "community", "saint", "new"]);

/** The club a role is held at, or null: "TAMID Group at the University of Chicago" → "TAMID Group". */
export function clubOfRole(org: string, kind: ProposedJob["kind"], schoolLabel: string | null): string | null {
  if (kind === "before" || kind === "side" || NOT_CLUB.test(org)) return null;
  const schoolWords = (schoolLabel ?? "").toLowerCase().replace(/[^a-z ]+/g, " ").split(/\s+/).filter((w) => w.length > 2 && !SCHOOL_FILLER.has(w));
  const words = new Set(org.toLowerCase().replace(/[^a-z ]+/g, " ").split(/\s+/));
  const onCampus = CAMPUS_WORD.test(org) || schoolWords.some((w) => words.has(w));
  if (CLUB_BRAND.test(org) || (CLUB_WORD.test(org) && (onCampus || kind === "campus"))) {
    const name = cleanClubName(org);
    return name.length >= 2 ? name : null;
  }
  return null;
}

/** Firm names compared loosely: "J.P. Morgan" and "JP Morgan Inc." are the same. */
const orgKey = (n: string) =>
  n.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, "").split(/\s+/).filter((w) => w && !["the", "inc", "llc", "lp", "ltd", "co", "corp", "corporation", "company", "group", "plc", "and"].includes(w)).join(" ");

/**
 * The record this person was already imported as, if one matches: same graduation year (and school, when known)
 * and at least two of the same jobs or recruiting wins, or every item on a smaller record. Two equally good
 * matches mean it can't tell, so none.
 */
async function findImported(db: Db, p: { schoolId: number | null; gradYear: number | null; jobs: (ProposedJob & { clubTrack?: string | null })[] }, trackIds: Map<string, number>): Promise<AlreadyImported | null> {
  if (!p.gradYear) return null;
  const candidates = await db
    .select({ id: t.profiles.id })
    .from(t.profiles)
    .where(and(eq(t.profiles.source, "enrichment"), eq(t.profiles.gradYear, p.gradYear), p.schoolId ? eq(t.profiles.schoolId, p.schoolId) : undefined));
  if (!candidates.length) return null;
  const ids = candidates.map((c) => c.id);
  const [pos, att] = await Promise.all([
    db.select({ profileId: t.positions.profileId, start: t.positions.startYear, name: t.orgs.name, aliases: t.orgs.aliases }).from(t.positions).innerJoin(t.orgs, eq(t.orgs.id, t.positions.orgId)).where(inArray(t.positions.profileId, ids)),
    db.select({ profileId: t.attempts.profileId, trackId: t.attempts.trackId, cycle: t.attempts.cycleYear }).from(t.attempts).where(inArray(t.attempts.profileId, ids)),
  ]);
  const jobKeys = new Set(p.jobs.map((j) => `${orgKey(j.org)}|${j.start}`));
  const winKeys = new Set(
    p.jobs.flatMap((j) => {
      const id = trackIds.get(j.trackSlug ?? j.clubTrack ?? "");
      return id ? [`${id}|${j.start - 1}`] : [];
    }),
  );
  const scored = ids.map((id) => {
    const ps = pos.filter((x) => x.profileId === id);
    const as = att.filter((x) => x.profileId === id);
    const hits = ps.filter((x) => [x.name, ...(x.aliases ?? [])].some((n) => jobKeys.has(`${orgKey(n)}|${x.start}`))).length + as.filter((x) => winKeys.has(`${x.trackId}|${x.cycle}`)).length;
    return { id, hits, total: ps.length + as.length, ps, as };
  });
  const good = scored.filter((c) => c.hits >= 2 || (c.hits >= 1 && c.hits === c.total)).sort((a, b) => b.hits - a.hits);
  if (!good.length || (good[1] && good[1].hits === good[0].hits)) return null;
  const best = good[0];
  // Club roles an earlier import counted as a job or a recruiting win.
  const trackName = new Map([...trackIds].map(([slug, id]) => [id, slug.replace(/-/g, " ")]));
  const clubItems: string[] = [];
  for (const j of p.jobs.filter((x) => x.club)) {
    if (best.ps.some((x) => [x.name, ...(x.aliases ?? [])].some((n) => orgKey(n) === orgKey(j.org)) && x.start === j.start)) clubItems.push(`"${j.title}" at ${j.org} is counted as a job`);
    const win = j.clubTrack && trackIds.get(j.clubTrack);
    if (win && best.as.some((x) => x.trackId === win && x.cycle === j.start - 1)) clubItems.push(`${j.org} is counted as a successful ${trackName.get(win)} attempt (${j.start - 1})`);
  }
  return { profileId: best.id, clubItems };
}

/** Which recruiting goal an internship title points to, if any. */
export function trackOf(title: string, industry: string | null): string | null {
  // The title decides first; the provider's industry label only breaks ties.
  // An industry label alone is only trusted for finance and consulting (an "Intern" at a software company could be anything).
  const fromIndustry = industry && !ambiguousFundLabel(industry) ? trackFrom(industry) : null;
  return trackFrom(title) ?? (fromIndustry && ["investment-banking", "private-equity", "venture-capital", "management-consulting"].includes(fromIndustry) ? fromIndustry : null);
}
/** LinkedIn's "Venture Capital & Private Equity" industry covers both fields, so it can't pick one. */
export const ambiguousFundLabel = (industry: string | null) => Boolean(industry && /venture/i.test(industry) && /private equity/i.test(industry));

/** "Incoming Summer 2027 Analyst" → 2027; otherwise the listed start year. */
const titleYear = (title: string) => {
  const m = title.match(/\b(20\d{2})\b/);
  return m ? Number(m[1]) : null;
};
const cleanTitle = (title: string) => title.replace(/\bincoming\b/gi, "").replace(/\b(summer|winter|fall|spring)?\s*20\d{2}\b/gi, "").replace(/\s+/g, " ").trim();

/** Business and professional schools are listed under their university in the directory. */
const SCHOOL_ALIASES: [RegExp, string][] = [
  [/wharton/i, "University of Pennsylvania"], [/booth school|chicago booth/i, "University of Chicago"], [/dyson school/i, "Cornell University"],
  [/zicklin/i, "Baruch College"], [/kellogg school/i, "Northwestern University"], [/stern school/i, "New York University"], [/sloan school/i, "Massachusetts Institute of Technology"],
  [/harvard business school/i, "Harvard University"], [/columbia business school/i, "Columbia University"], [/haas school/i, "University of California, Berkeley"], [/ross school/i, "University of Michigan"],
  [/tuck school/i, "Dartmouth College"], [/fuqua/i, "Duke University"], [/mccombs/i, "University of Texas at Austin"], [/stanford graduate school of business/i, "Stanford University"],
];
export function schoolAlias(raw: string): string {
  const hit = SCHOOL_ALIASES.find(([re]) => re.test(raw));
  if (hit) return hit[1];
  const name = raw.replace(/\s*\([^)]*\)\s*$/, "").replace(/^the\s+/i, "").trim();
  const abbr = ABBREVIATIONS[name.toLowerCase()];
  if (abbr) return abbr;
  // "University of Toronto - Rotman School of Management" → "University of Toronto", but
  // "Ben - Gurion University of the Negev" → "Ben-Gurion University of the Negev".
  const [left, right] = name.split(/\s+[-–]\s+/, 2);
  if (right && /school|faculty|campus|college of|business|management|trinity college/i.test(right) && /universit|college|institute/i.test(left)) return left.trim();
  return name.replace(/\s+[-–]\s+/g, "-");
}
const ABBREVIATIONS: Record<string, string> = {
  ucl: "University College London", ucla: "University of California, Los Angeles", nyu: "New York University", mit: "Massachusetts Institute of Technology",
  lse: "London School of Economics and Political Science", usc: "University of Southern California", upenn: "University of Pennsylvania", uiuc: "University of Illinois Urbana-Champaign",
  "uc berkeley": "University of California, Berkeley", cmu: "Carnegie Mellon University", "georgia tech": "Georgia Institute of Technology",
};

export function parsePdl(text: string): PdlProfile[] {
  const json = JSON.parse(text) as { profiles?: unknown };
  if (!json || !Array.isArray(json.profiles)) throw new Error("This doesn't look like an enrichment export: no \"profiles\" list.");
  return json.profiles.slice(0, 2000) as PdlProfile[];
}

/** Proposes one path per person. Writes nothing. */
export async function proposeImport(db: Db, text: string): Promise<Proposed[]> {
  const profiles = parsePdl(text);
  const schoolCache = new Map<string, { id: number; label: string } | null>();
  const findSchool = async (rawName: string) => {
    const raw = schoolAlias(rawName);
    const k = raw.toLowerCase();
    if (!schoolCache.has(k)) {
      const hits = await search(db, raw.replace(/^the\s+/i, ""), ["school"], 3);
      const exact = hits.find((h) => h.label.toLowerCase() === raw.toLowerCase().replace(/^the\s+/, ""));
      schoolCache.set(k, exact ? { id: exact.id, label: exact.label } : hits[0] && hits[0].score > 0.6 ? { id: hits[0].id, label: hits[0].label } : null);
    }
    return schoolCache.get(k)!;
  };
  // A plain "Summer Analyst" at a firm the directory knows as PE, VC, hedge fund or consulting points to that field.
  const orgTrack = new Map<string, string | null>();
  const trackOfOrg = async (org: string) => {
    const k = org.toLowerCase();
    if (!orgTrack.has(k)) {
      const [o] = await db.select({ type: t.orgs.type }).from(t.orgs).where(sql`lower(${t.orgs.name}) = ${k}`).limit(1);
      orgTrack.set(k, ({ pe: "private-equity", vc: "venture-capital", hf: "hedge-funds", consulting: "management-consulting" } as Record<string, string>)[o?.type ?? ""] ?? null);
    }
    return orgTrack.get(k)!;
  };
  const trackIds = new Map((await db.select({ id: t.tracks.id, slug: t.tracks.slug }).from(t.tracks)).map((x) => [x.slug, x.id]));
  const clubCache = new Map<string, ProposedClub["match"]>();
  const out: Proposed[] = [];
  for (const [key, p] of profiles.entries()) {
    const warnings: string[] = [];
    // Skip high schools, gap-year programs and summer courses, but never an entry that lists a degree.
    const isUniversity = (n: string) => /universit|\bcollege\b/i.test(n) && !/collegiate|preparatory|grammar/i.test(n);
    const eds = (p.education ?? []).filter((e) => e.school && !NOT_A_SCHOOL.test(e.school) && ((e.degrees ?? []).length > 0 || isUniversity(e.school) || !NOT_COLLEGE.test(e.school)));
    const degreeOf = (e: PdlEducation) => (e.degrees ?? []).join(" ");
    const bachelor = eds.filter((e) => /bachelor/i.test(degreeOf(e)) && !/master|mba|business administration$/i.test(degreeOf(e))).sort((a, b) => (year(b.end_date) ?? 0) - (year(a.end_date) ?? 0));
    const anyCollege = eds.filter((e) => /universit|college|institute of tech/i.test(e.school ?? ""));
    let main = bachelor[0] ?? anyCollege.sort((a, b) => (year(b.end_date) ?? 0) - (year(a.end_date) ?? 0))[0];
    for (const b of bachelor) if (b.school && (await findSchool(b.school))) { main = b; break; } // first one the directory knows
    const mba = eds.find((e) => /master of business|mba/i.test(degreeOf(e)));
    const school = main?.school ? await findSchool(main.school) : null;
    if (!main) warnings.push("No college found: pick the school.");
    else if (!school) warnings.push(`"${main.school}" isn't in the directory: pick the school.`);
    // When the college has no dates, finishing secondary school is the best clue to when college started.
    const schoolEnd = (p.education ?? []).filter((e) => e.school && !eds.includes(e) && year(e.end_date)).map((e) => e.end_date!).sort().pop() ?? null;
    let gradYear = year(main?.end_date ?? null);
    if (main && !gradYear && year(main.start_date)) {
      gradYear = year(main.start_date)! + 4;
      warnings.push(`Graduation year estimated as ${gradYear} from the start year: check it.`);
    } else if (main && !gradYear) warnings.push(schoolEnd ? `No graduation year listed (finished school in ${year(schoolEnd)}, so probably ${year(schoolEnd)! + 3} or ${year(schoolEnd)! + 4}).` : "No graduation year listed.");
    const majors = (main?.majors ?? []).filter(Boolean);
    const recognised = [...new Set(majors.map((m) => majorToCip(m)).filter((c): c is string => Boolean(c)))];
    const majorRaw = majors.find((m) => majorToCip(m)) ?? majors[0] ?? null;
    const majorCip2 = recognised[0] ?? null;
    const secondMajorCip2 = recognised[1] ?? null;
    if (!majorCip2) warnings.push(majorRaw ? `Major "${majorRaw}" not recognised: pick it.` : "No major listed: pick it.");
    if (majors.length > 1) warnings.push(`Several majors listed (${majors.join(", ")}): check which is the main one.`);
    const matchedBachelors = new Set<string>();
    for (const b of bachelor) {
      const m = b.school ? await findSchool(b.school) : null;
      if (m) matchedBachelors.add(m.label);
    }
    if (matchedBachelors.size > 1) warnings.push(`Bachelor's degrees listed at ${[...matchedBachelors].join(" and ")}; check the school.`);
    const collegeStart = year(main?.start_date ?? null) ?? (gradYear ? gradYear - 4 : null) ?? year(schoolEnd);
    // Month precision: a summer job that ends in June before a September start is still before college.
    // Transfer students started college at their first university, not the one they'll graduate from. Only stays of
    // six months or more that begin after secondary school ends count (not pre-college programs held at a university),
    // and never a graduate degree.
    const schoolEndMonth = ym(schoolEnd, 6);
    const firstUniversity = eds
      .filter((e) => /universit|college|institute/i.test(e.school ?? "") && !/master|mba|doctor|ph\.?d/i.test(degreeOf(e)))
      .filter((e) => ym(e.start_date, 9) !== null && ym(e.end_date, 6) !== null && ym(e.end_date, 6)! - ym(e.start_date, 9)! >= 6)
      .filter((e) => schoolEndMonth === null || ym(e.start_date, 9)! >= schoolEndMonth - 3)
      .map((e) => ym(e.start_date, 9)!)
      .sort((a, b) => a - b)[0];
    const mainStart = ym(main?.start_date, 9) ?? (gradYear ? (gradYear - 4) * 12 + 8 : null) ?? ym(schoolEnd, 9);
    const collegeStartMonth = firstUniversity !== undefined && (mainStart === null || firstUniversity < mainStart) ? firstUniversity : mainStart;

    const jobs: (ProposedJob & { clubTrack?: string | null })[] = [];
    for (const [i, x] of (p.experience ?? []).filter((e) => e.company && e.title && year(e.start_date)).entries()) {
      jobs.push(await (async () => {
        const title = String(x.title);
        const org = String(x.company);
        const start = titleYear(title) && /incoming/i.test(title) ? titleYear(title)! : year(x.start_date)!;
        const end = year(x.end_date);
        let kind: ProposedJob["kind"] = PROGRAM.test(title) ? "program" : INTERN.test(title) ? "internship" : "job";
        const universityRole = /universit|college/i.test(org) && /member|student|ambassador|team|assistant at the office/i.test(title);
        if (CAMPUS_ORG.test(org) || universityRole || (CAMPUS_TITLE.test(title) && /higher education|professional training|non-profit/i.test(x.industry ?? ""))) kind = "campus";
        if (SIDE_ROLE.test(title) || CAMP_ORG.test(org)) kind = "side";
        // Something still going on is never "before college": it carries on into it.
        const lastMonth = x.end_date ? ym(x.end_date, 12) : null;
        if (collegeStartMonth !== null && lastMonth !== null && lastMonth <= collegeStartMonth) kind = "before";
        // "Incoming Investment Banking Analyst" with no internship words is a full-time offer: it starts after graduating.
        // So is a current analyst role with no end date once they've graduated (providers often list the offer date as the start).
        const thisYear = new Date().getFullYear();
        const incomingFullTime = kind === "job" && (/^\s*incoming\b/i.test(title) || (end === null && gradYear !== null && gradYear <= thisYear && start >= gradYear - 1));
        // Otherwise, before graduation an analyst title is an internship unless it's clearly not one.
        if (kind === "job" && !incomingFullTime && gradYear && start < gradYear && !/\b(co-?founder|founder|founding|chief|ceo|managing director|managing partner|general partner)\b/i.test(title)) kind = "internship";
        const startYear = incomingFullTime && gradYear ? Math.max(start, gradYear) : start;
        // Audit, tax and assurance internships now count toward Accounting & Audit (D-055).
        // The title decides first, then what the directory knows about the firm, then the provider's industry label.
        // LinkedIn's combined "Venture Capital & Private Equity" label is a guess between the two, so it's flagged.
        const eligible = kind === "internship";
        const guessed = eligible && !trackOf(title, null) && !(await trackOfOrg(org)) && ambiguousFundLabel(x.industry);
        // With the combined label, the firm's name is the next clue; otherwise venture capital, as before, flagged.
        const byName = /ventur|angel|seed|foundry|\bvc\b/i.test(org) ? "venture-capital" : /equity|buyout|secondar|credit/i.test(org) ? "private-equity" : "venture-capital";
        const trackSlug = eligible ? (trackOf(title, null) ?? (await trackOfOrg(org)) ?? trackOf(title, x.industry) ?? (guessed ? byName : null)) : null;
        // A student club is a club membership, never a job or a recruiting win (D-070).
        const club = clubOfRole(org, kind, school?.label ?? main?.school ?? null);
        if (club) {
          const clubTrack = trackSlug;
          return { i, org, title: cleanTitle(title) || title, start: startYear, end: end !== null && end < startYear ? null : end, kind: "campus" as const, trackSlug: null, include: false, note: `Club: ${club}`, industry: x.industry ?? null, club, clubTrack };
        }
        const include = kind === "job" || (kind === "internship" && trackSlug !== null);
        const note =
          kind === "job" ? "Job" :
          kind === "internship" ? (trackSlug ? `Internship: counted as a successful ${trackSlug.replace(/-/g, " ")} attempt${guessed ? " (the provider's label says PE or VC: check)" : ""}` : "Internship with no clear field: left out") :
          kind === "campus" ? "Club or campus role: left out" : kind === "side" ? "Volunteer, camp or side role: left out" : kind === "program" ? "Program or scholarship: left out" : "Before college: left out";
        return { i, org, title: cleanTitle(title) || title, start: startYear, end: end !== null && end < startYear ? null : end, kind, trackSlug, include, note, industry: x.industry ?? null };
      })());
    }
    if (mba && main && mba !== main) warnings.push(`Also has an MBA (${mba.school}); this imports the bachelor's.`);
    if (!jobs.some((j) => j.include)) warnings.push("Nothing from college onward to import yet: tick something or skip them for now.");
    // One entry per club, whatever roles they held there, matched to the club's page at their school.
    const clubs: ProposedClub[] = [];
    for (const j of jobs.filter((x) => x.club)) {
      const k = clubKey(j.club!, school?.label ?? "");
      const same = clubs.find((c) => clubKey(c.name, school?.label ?? "") === k);
      if (same) {
        if (!same.roles.includes(j.title)) same.roles.push(j.title);
        continue;
      }
      const ck = `${school?.id ?? 0}|${k}`;
      if (!clubCache.has(ck)) clubCache.set(ck, await matchClub(db, j.club!, school?.id ?? null));
      clubs.push({ name: j.club!, roles: [j.title], match: clubCache.get(ck)! });
    }
    const already = await findImported(db, { schoolId: school?.id ?? null, gradYear, jobs }, trackIds);
    out.push({ key, name: p.name ?? `Person ${key + 1}`, url: p.linkedin_url ?? null, schoolId: school?.id ?? null, schoolLabel: school?.label ?? null, schoolRaw: main?.school ?? null, gradYear, degreeLevel: "bachelors", majorCip2, majorRaw, secondMajorCip2, majorsListed: majors, jobs: jobs.map(({ clubTrack: _c, ...j }) => j), warnings, clubs, already });
  }
  return out;
}

/** Imports the people the admin approved. Re-proposes from the file on the server; decisions only choose. */
export async function commitEnrichment(db: Db, text: string, decisions: Decision[], adminId: string, now = new Date()) {
  const proposals = await proposeImport(db, text);
  const tracks = new Map((await db.select({ id: t.tracks.id, slug: t.tracks.slug }).from(t.tracks)).map((x) => [x.slug, x.id]));
  const results: { key: number; ok: boolean; profileId?: number; clubs?: number; errors?: string[] }[] = [];
  // Club names are joined to the club's page at the person's school, or start one (no creator: an import isn't a leader).
  const addClubs = async (userId: string, schoolId: number | null, names: string[]) => {
    let n = 0;
    for (const name of names) if ((await addClubToPath(db, userId, { name, schoolId }, { createdBy: null })).ok) n++;
    return n;
  };
  for (const d of decisions) {
    const p = proposals.find((x) => x.key === d.key);
    if (!p) continue;
    const clubNames = [...new Set((d.clubs ?? []).map((c) => cleanClubName(String(c))).filter((c) => c.length >= 2))].slice(0, 20);
    if (d.mode === "clubs") {
      // Already imported: only their clubs are added, to the record the file matched (checked again here).
      if (!p.already || p.already.profileId !== d.profileId) {
        results.push({ key: d.key, ok: false, errors: ["They no longer match an imported record: import them as a new person instead."] });
        continue;
      }
      if (!clubNames.length) {
        results.push({ key: d.key, ok: false, errors: ["Tick at least one club to add."] });
        continue;
      }
      const [rec] = await db.select({ userId: t.profiles.userId, schoolId: t.profiles.schoolId }).from(t.profiles).where(eq(t.profiles.id, p.already.profileId));
      results.push({ key: d.key, ok: true, profileId: p.already.profileId, clubs: await addClubs(rec.userId, rec.schoolId, clubNames) });
      continue;
    }
    const errors: string[] = [];
    if ((d.consent ?? "").trim().length < 4) errors.push("Note how and when they agreed.");
    if (!(GPA_BANDS as readonly string[]).includes(d.gpaBand) && d.gpaBand !== "unknown") errors.push("Pick a GPA band, or \"Not known\".");
    const chosen = p.jobs.filter((j) => d.include.includes(j.i));
    const positions = chosen.filter((j) => j.kind !== "internship").map((j) => ({ orgName: j.org, roleName: j.title, startYear: j.start, endYear: j.end && j.end >= j.start ? j.end : null, orgTypeHint: orgTypeFromIndustry(j.industry, j.org) }));
    const seen = new Set<string>();
    // The admin's pick of field wins over the proposal; a ticked internship needs one.
    const fieldOf = (j: ProposedJob) => {
      const picked = d.fields?.[j.i];
      return picked && tracks.has(picked) ? picked : j.trackSlug && tracks.has(j.trackSlug) ? j.trackSlug : null;
    };
    for (const j of chosen) if (j.kind === "internship" && !fieldOf(j)) errors.push(`Pick a field for "${j.title}" or untick it.`);
    const attempts = chosen
      .filter((j) => j.kind === "internship" && fieldOf(j))
      .map((j) => ({ trackId: tracks.get(fieldOf(j)!)!, cycleYear: j.start - 1, stageReached: "offer", outcome: "offer_accepted", nextPositionIndex: null }))
      .filter((a) => (seen.has(`${a.trackId}|${a.cycleYear}`) ? false : (seen.add(`${a.trackId}|${a.cycleYear}`), true)));
    if (errors.length) {
      results.push({ key: d.key, ok: false, errors });
      continue;
    }
    const v = validateSubmission(
      {
        email: placeholderEmail(), attest13: true, attestAdultOrEnrolled: true,
        schoolId: d.schoolId !== undefined ? d.schoolId : p.schoolId, gradYear: d.gradYear ?? p.gradYear, degreeLevel: d.degreeLevel ?? p.degreeLevel,
        majorCip2: d.majorCip2 ?? p.majorCip2 ?? "", secondMajorCip2: (d.secondMajorCip2 !== undefined ? d.secondMajorCip2 : p.secondMajorCip2) || null,
        gpaBand: d.gpaBand, interests: [], positions, attempts, referral: "enrichment",
      },
      now,
      { gpaOptional: true },
    );
    if (!v.ok) {
      results.push({ key: d.key, ok: false, errors: v.errors });
      continue;
    }
    const entry: EntryMeta = { source: "enrichment", provenance: "founder_entered", reviewStatus: "approved", enteredBy: adminId, consentEvidence: `${d.consent.trim().slice(0, 240)} · data: People Data Labs enrichment` };
    try {
      const saved = await saveSubmission(db, v.value, { now, entry });
      results.push({ key: d.key, ok: true, profileId: saved.profileId, clubs: await addClubs(saved.userId, v.value.schoolId, clubNames) });
    } catch (err) {
      results.push({ key: d.key, ok: false, errors: [(err as Error).message] });
    }
  }
  return results;
}
