// Admin record management (brief §9): manual entry, CSV import with validation and duplicate detection,
// consent records, provenance, review, editing and deletion. Admin-only callers (checked in app/admin).
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import * as t from "../db/schema";
import { parseCsvLine } from "./census";
import type { Db } from "./db";
import { search } from "./search";
import { PLACEHOLDER_DOMAIN, isPlaceholderEmail, saveSubmission, validateSubmission, type EntryMeta, type SubmissionInput } from "./submit";
import { CIP2, DEGREE_LEVELS, GPA_BANDS, OUTCOMES, STAGES } from "./taxonomy";

export const REVIEW_STATUSES = ["pending", "approved", "rejected"] as const;
export const PROVENANCES = ["self_reported", "founder_entered", "evidence_verified"] as const;
export const PROVENANCE_LABELS: Record<string, string> = { self_reported: "Self-reported", founder_entered: "Founder-entered", evidence_verified: "Evidence-verified" };

export const placeholderEmail = () => `contributor-${crypto.randomUUID().slice(0, 12)}@${PLACEHOLDER_DOMAIN}`;

export async function listRecords(db: Db, f: { status?: string; source?: string; q?: string; limit?: number }) {
  const where = [] as ReturnType<typeof eq>[];
  if (f.status && (REVIEW_STATUSES as readonly string[]).includes(f.status)) where.push(eq(t.profiles.reviewStatus, f.status));
  if (f.source && ["self", "founder", "csv", "enrichment"].includes(f.source)) where.push(eq(t.profiles.source, f.source));
  where.push(eq(t.profiles.isSynthetic, false));
  const q = (f.q ?? "").trim();
  const rows = await db
    .select({
      id: t.profiles.id, createdAt: t.profiles.createdAt, source: t.profiles.source, provenance: t.profiles.provenance, review: t.profiles.reviewStatus,
      verifiedAt: t.profiles.verifiedAt, gradYear: t.profiles.gradYear, school: t.schools.name, email: t.users.email,
    })
    .from(t.profiles)
    .innerJoin(t.users, eq(t.users.id, t.profiles.userId))
    .leftJoin(t.schools, eq(t.schools.id, t.profiles.schoolId))
    .where(and(...where, q ? (/^\d+$/.test(q) ? eq(t.profiles.id, Number(q)) : or(ilike(t.users.email, `%${q}%`), ilike(t.schools.name, `%${q}%`))) : undefined))
    .orderBy(desc(t.profiles.id))
    .limit(f.limit ?? 100);
  return rows.map((r) => ({ ...r, email: isPlaceholderEmail(r.email) ? null : r.email }));
}

export async function recordCounts(db: Db) {
  const rows = await db.select({ review: t.profiles.reviewStatus, source: t.profiles.source, n: sql<number>`count(*)::int` }).from(t.profiles).where(eq(t.profiles.isSynthetic, false)).groupBy(t.profiles.reviewStatus, t.profiles.source);
  const by = (k: "review" | "source", v: string) => rows.filter((r) => r[k] === v).reduce((s, r) => s + Number(r.n), 0);
  return { pending: by("review", "pending"), approved: by("review", "approved"), rejected: by("review", "rejected"), self: by("source", "self"), founder: by("source", "founder"), csv: by("source", "csv"), enrichment: by("source", "enrichment") };
}

export async function getRecord(db: Db, id: number) {
  const [p] = await db
    .select({ profile: t.profiles, email: t.users.email, emailType: t.users.emailType, userId: t.users.id, school: t.schools.name, reminders: t.users.remindersOptIn })
    .from(t.profiles)
    .innerJoin(t.users, eq(t.users.id, t.profiles.userId))
    .leftJoin(t.schools, eq(t.schools.id, t.profiles.schoolId))
    .where(eq(t.profiles.id, id));
  if (!p) return null;
  const positions = await db.select({ id: t.positions.id, org: t.orgs.name, role: t.roles.name, start: t.positions.startYear, end: t.positions.endYear, comp: t.positions.compBand, hours: t.positions.hoursBand, sat: t.positions.satisfaction })
    .from(t.positions).innerJoin(t.orgs, eq(t.orgs.id, t.positions.orgId)).innerJoin(t.roles, eq(t.roles.id, t.positions.roleId)).where(eq(t.positions.profileId, id)).orderBy(t.positions.startYear);
  const attempts = await db.select({ id: t.attempts.id, track: t.tracks.name, cycle: t.attempts.cycleYear, stage: t.attempts.stageReached, outcome: t.attempts.outcome })
    .from(t.attempts).innerJoin(t.tracks, eq(t.tracks.id, t.attempts.trackId)).where(eq(t.attempts.profileId, id));
  const offers = await db.select({ id: t.offers.id, org: t.orgs.name, cycle: t.offers.cycleYear, decision: t.offers.decision, reasons: t.offers.reasons, comp: t.offers.compBand })
    .from(t.offers).innerJoin(t.orgs, eq(t.orgs.id, t.offers.orgId)).where(eq(t.offers.profileId, id));
  const intents = await db.select({ id: t.intentions.id, track: t.tracks.name, kind: t.intentions.kind, year: t.intentions.asOfYear }).from(t.intentions).innerJoin(t.tracks, eq(t.tracks.id, t.intentions.trackId)).where(eq(t.intentions.profileId, id));
  const checkins = await db.select().from(t.checkins).where(eq(t.checkins.profileId, id)).orderBy(desc(t.checkins.recordedMonth));
  const consents = await db.select().from(t.consents).where(eq(t.consents.profileId, id)).orderBy(desc(t.consents.grantedAt));
  return { ...p, email: isPlaceholderEmail(p.email) ? null : p.email, positions, attempts, offers, intents, checkins, consents };
}

export async function updateRecord(db: Db, id: number, f: { gradYear?: number; majorCip2?: string; gpaBand?: string; degreeLevel?: string; provenance?: string; reviewStatus?: string }) {
  const set: Partial<typeof t.profiles.$inferInsert> = { updatedAt: new Date() };
  if (f.gradYear && f.gradYear >= 1960 && f.gradYear <= new Date().getFullYear() + 6) set.gradYear = f.gradYear;
  if (f.majorCip2 && CIP2[f.majorCip2]) set.majorCip2 = f.majorCip2;
  if (f.gpaBand && (GPA_BANDS as readonly string[]).includes(f.gpaBand)) set.gpaBand = f.gpaBand as never;
  if (f.gpaBand === "unknown") set.gpaBand = null;
  if (f.degreeLevel && (DEGREE_LEVELS as readonly string[]).includes(f.degreeLevel)) set.degreeLevel = f.degreeLevel as never;
  if (f.provenance && (PROVENANCES as readonly string[]).includes(f.provenance)) set.provenance = f.provenance as never;
  if (f.reviewStatus && (REVIEW_STATUSES as readonly string[]).includes(f.reviewStatus)) set.reviewStatus = f.reviewStatus;
  await db.update(t.profiles).set(set).where(eq(t.profiles.id, id));
}

export async function setReview(db: Db, ids: number[], status: (typeof REVIEW_STATUSES)[number]) {
  if (ids.length) await db.update(t.profiles).set({ reviewStatus: status, updatedAt: new Date() }).where(inArray(t.profiles.id, ids));
}

const ROW_TABLES = { position: t.positions, attempt: t.attempts, offer: t.offers, intention: t.intentions, checkin: t.checkins } as const;
export type RowKind = keyof typeof ROW_TABLES;
export async function deleteRow(db: Db, profileId: number, kind: RowKind, rowId: number) {
  const table = ROW_TABLES[kind];
  await db.delete(table).where(and(eq(table.id, rowId), eq(table.profileId, profileId)));
}

/** Deletes a record. A founder-entered contributor without an email has nothing else, so the user goes too. */
export async function deleteRecord(db: Db, profileId: number) {
  const [p] = await db.select({ userId: t.profiles.userId, email: t.users.email }).from(t.profiles).innerJoin(t.users, eq(t.users.id, t.profiles.userId)).where(eq(t.profiles.id, profileId));
  if (!p) return;
  await db.delete(t.profiles).where(eq(t.profiles.id, profileId));
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(t.profiles).where(eq(t.profiles.userId, p.userId));
  if (Number(n) === 0 && isPlaceholderEmail(p.email)) await db.delete(t.users).where(eq(t.users.id, p.userId));
}

export async function addConsent(db: Db, profileId: number, kind: string, evidence: string) {
  const [p] = await db.select({ userId: t.profiles.userId }).from(t.profiles).where(eq(t.profiles.id, profileId));
  if (p) await db.insert(t.consents).values({ userId: p.userId, profileId, kind, method: "founder_recorded", evidence: evidence.slice(0, 300) });
}
export async function revokeConsent(db: Db, consentId: number) {
  await db.update(t.consents).set({ revokedAt: new Date() }).where(eq(t.consents.id, consentId));
}

// ---------------------------------------------------------------------------------------------
// CSV import: one row per person, up to three jobs and two attempts (D-046).
// ---------------------------------------------------------------------------------------------
export const CSV_COLUMNS = [
  "email", "school", "grad_year", "degree", "major", "gpa", "original_goal",
  "job1_employer", "job1_role", "job1_start", "job1_end", "job1_pay_band",
  "job2_employer", "job2_role", "job2_start", "job2_end", "job2_pay_band",
  "job3_employer", "job3_role", "job3_start", "job3_end", "job3_pay_band",
  "tried_for", "tried_year", "furthest_stage", "outcome",
  "tried_for_2", "tried_year_2", "furthest_stage_2", "outcome_2",
  "consent_note", "evidence_verified",
] as const;
export const CSV_TEMPLATE = `${CSV_COLUMNS.join(",")}
,University of Chicago,2024,bachelors,Economics,3.7-3.89,Investment Banking,Deloitte,Transaction Advisory Associate,2024,,60-100k,,,,,,,,,,,Investment Banking,2023,final_round,no_offer,,,,,"Agreed by email, Dec 2026",no
`;

export type ImportRow = { line: number; ok: boolean; errors: string[]; warnings: string[]; duplicateOf: number | null; input?: SubmissionInput; evidence?: string; verified?: boolean; summary: string };

/** GPA as a number becomes its band; only the band is ever stored (§14.4). */
export function gpaToBand(raw: string): string | null {
  const v = raw.trim();
  if ((GPA_BANDS as readonly string[]).includes(v)) return v;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 4.5) return null;
  return n < 3 ? "<3.0" : n < 3.4 ? "3.0-3.39" : n < 3.7 ? "3.4-3.69" : n < 3.9 ? "3.7-3.89" : "3.9+";
}
/** Common majors and where the CIP 2020 taxonomy files them. */
const MAJOR_SYNONYMS: Record<string, string> = {
  economics: "45", "business economics": "45", "applied economics": "45", "financial economics": "45", "political science": "45", government: "45",
  "political science and government": "45", politics: "45", "urban studies": "45", sociology: "45", anthropology: "45", "international relations": "45",
  finance: "52", accounting: "52", management: "52", "business administration": "52", "business management": "52", marketing: "52", "real estate": "52",
  "computer science": "11", "information science": "11", "data science": "30", "cognitive science": "30", neuroscience: "26",
  mathematics: "27", "applied mathematics": "27", statistics: "27", "computer science and mathematics": "11",
  physics: "40", chemistry: "40", engineering: "14", "mechanical engineering": "14", "electrical engineering": "14", "nuclear engineering": "14",
  art: "50", "art history": "50", "history of art": "50", "fine arts": "50", "studio art": "50", "industrial design": "50", design: "50", "graphic design": "50", architecture: "04",
  "english language": "23", "english language and literature": "23", literature: "23", "international business": "52", leadership: "52",
  philosophy: "38", "religious studies": "38", history: "54", english: "23", classics: "16", russian: "16", spanish: "16", "public policy": "44",
};
export function majorToCip(raw: string): string | null {
  const v = raw.trim().toLowerCase();
  if (/^\d{2}$/.test(v) && CIP2[v]) return v;
  if (!v) return null;
  if (MAJOR_SYNONYMS[v]) return MAJOR_SYNONYMS[v];
  const hit = Object.entries(CIP2).find(([, name]) => name.toLowerCase() === v) ?? Object.entries(CIP2).find(([, name]) => name.toLowerCase().includes(v) || v.includes(name.toLowerCase().split(" (")[0]));
  return hit?.[0] ?? null;
}

export async function previewImport(db: Db, text: string, now = new Date()): Promise<ImportRow[]> {
  const lines = text.replace(/\r/g, "").split("\n").filter((l) => l.trim());
  if (!lines.length) return [];
  const header = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const missing = ["school", "grad_year", "major", "gpa", "consent_note"].filter((c) => !header.includes(c));
  if (missing.length) return [{ line: 1, ok: false, errors: [`Missing columns: ${missing.join(", ")}. Download the template.`], warnings: [], duplicateOf: null, summary: "Header" }];
  const tracks = await db.select({ id: t.tracks.id, name: t.tracks.name, slug: t.tracks.slug }).from(t.tracks);
  const trackOf = (v: string) => tracks.find((x) => x.name.toLowerCase() === v.trim().toLowerCase() || x.slug === v.trim().toLowerCase())?.id ?? null;
  const schoolCache = new Map<string, { id: number; label: string } | null>();
  const out: ImportRow[] = [];
  const seenInFile = new Map<string, number>();

  for (let i = 1; i < lines.length && i <= 1000; i++) {
    const cells = parseCsvLine(lines[i]);
    const get = (c: string) => (cells[header.indexOf(c)] ?? "").trim();
    const errors: string[] = [];
    const warnings: string[] = [];
    const schoolName = get("school");
    let school = schoolCache.get(schoolName.toLowerCase());
    if (school === undefined && schoolName) {
      const hits = await search(db, schoolName, ["school"], 3);
      const exact = hits.find((h) => h.label.toLowerCase() === schoolName.toLowerCase());
      school = exact ? { id: exact.id, label: exact.label } : hits[0] && hits[0].score > 0.6 ? { id: hits[0].id, label: hits[0].label } : null;
      schoolCache.set(schoolName.toLowerCase(), school);
    }
    if (schoolName && !school) errors.push(`School "${schoolName}" not found in the directory.`);
    if (school && school.label.toLowerCase() !== schoolName.toLowerCase()) warnings.push(`School matched to "${school.label}".`);
    // Blank or "unknown" GPA is allowed for records an admin enters (D-052); they stay out of GPA comparisons.
    const gpaRaw = get("gpa");
    const gpaKnown = !(gpaRaw === "" || gpaRaw.toLowerCase() === "unknown");
    const gpa = gpaKnown ? gpaToBand(gpaRaw) : null;
    if (gpaKnown && !gpa) errors.push("GPA must be a band like 3.4-3.69, a number like 3.55, or blank if not known.");
    if (!gpaKnown) warnings.push("GPA not known: this person is left out of GPA comparisons.");
    const major = majorToCip(get("major"));
    if (!major) errors.push(`Major "${get("major")}" not recognised. Use a field name from the form or its 2-digit code.`);
    const consent = get("consent_note");
    if (consent.length < 4) errors.push("consent_note is required: how and when they agreed.");
    const email = get("email").toLowerCase();
    const jobs = [1, 2, 3]
      .map((n) => ({ org: get(`job${n}_employer`), role: get(`job${n}_role`), start: get(`job${n}_start`), end: get(`job${n}_end`), pay: get(`job${n}_pay_band`) }))
      .filter((j) => j.org || j.role);
    const attempts = [["tried_for", "tried_year", "furthest_stage", "outcome"], ["tried_for_2", "tried_year_2", "furthest_stage_2", "outcome_2"]]
      .map(([a, b, c, d]) => ({ track: get(a), year: get(b), stage: get(c), outcome: get(d) }))
      .filter((x) => x.track);
    const attemptInputs = attempts.map((a, k) => {
      const trackId = trackOf(a.track);
      if (!trackId) errors.push(`Attempt ${k + 1}: "${a.track}" isn't a known goal.`);
      if (!(STAGES as readonly string[]).includes(a.stage)) errors.push(`Attempt ${k + 1}: furthest_stage must be one of ${STAGES.join(", ")}.`);
      if (!(OUTCOMES as readonly string[]).includes(a.outcome)) errors.push(`Attempt ${k + 1}: outcome must be one of ${OUTCOMES.join(", ")}.`);
      return { trackId: trackId ?? 0, cycleYear: Number(a.year), stageReached: a.stage, outcome: a.outcome, nextPositionIndex: null };
    });
    const original = get("original_goal") ? trackOf(get("original_goal")) : null;
    if (get("original_goal") && !original) warnings.push(`original_goal "${get("original_goal")}" ignored: not a known goal.`);
    const raw = {
      email: email || placeholderEmail(),
      attest13: true,
      attestAdultOrEnrolled: true,
      schoolId: school?.id ?? null,
      gradYear: Number(get("grad_year")),
      degreeLevel: get("degree") || "bachelors",
      majorCip2: major ?? "",
      gpaBand: gpa,
      interests: [],
      positions: jobs.map((j) => ({ orgName: j.org, roleName: j.role, startYear: Number(j.start), endYear: j.end ? Number(j.end) : null, compBand: j.pay || null })),
      attempts: attemptInputs,
      originalTrackId: original,
      referral: "import",
    };
    const v = validateSubmission(raw, now, { gpaOptional: true });
    if (!v.ok) errors.push(...v.errors.filter((e) => !errors.includes(e)));

    // Duplicates: same real email, or same school, class, major and first job in Exits or earlier in this file.
    let duplicateOf: number | null = null;
    if (email) {
      const [d] = await db.select({ id: t.profiles.id }).from(t.profiles).innerJoin(t.users, eq(t.users.id, t.profiles.userId)).where(eq(t.users.email, email)).limit(1);
      if (d) duplicateOf = d.id;
    }
    const first = jobs[0];
    const fingerprint = [school?.id, get("grad_year"), major, first?.org.toLowerCase(), first?.role.toLowerCase(), first?.start].join("|");
    if (!duplicateOf && school && first) {
      const [d] = await db
        .select({ id: t.profiles.id })
        .from(t.profiles)
        .innerJoin(t.positions, eq(t.positions.profileId, t.profiles.id))
        .innerJoin(t.orgs, eq(t.orgs.id, t.positions.orgId))
        .where(and(eq(t.profiles.schoolId, school.id), eq(t.profiles.gradYear, Number(get("grad_year"))), eq(t.profiles.majorCip2, major ?? ""), eq(t.positions.startYear, Number(first.start)), ilike(t.orgs.name, first.org)))
        .limit(1);
      if (d) duplicateOf = d.id;
    }
    if (seenInFile.has(fingerprint) && first) warnings.push(`Looks like the same person as row ${seenInFile.get(fingerprint)}.`);
    else if (first) seenInFile.set(fingerprint, i + 1);

    out.push({
      line: i + 1,
      ok: errors.length === 0 && !duplicateOf,
      errors,
      warnings,
      duplicateOf,
      input: v.ok ? v.value : undefined,
      evidence: consent,
      verified: /^(yes|y|true|1)$/i.test(get("evidence_verified")),
      summary: [school?.label ?? schoolName, get("grad_year"), first ? `${first.role} at ${first.org}` : attempts[0] ? `tried for ${attempts[0].track}` : ""].filter(Boolean).join(" · "),
    });
  }
  return out;
}

/** Imports the rows that passed preview. Each gets a consent record; nothing is imported twice. */
export async function commitImport(db: Db, rows: ImportRow[], adminId: string, now = new Date()): Promise<{ imported: number; ids: number[] }> {
  const ids: number[] = [];
  for (const r of rows) {
    if (!r.ok || !r.input) continue;
    const entry: EntryMeta = { source: "csv", provenance: r.verified ? "evidence_verified" : "founder_entered", reviewStatus: "approved", enteredBy: adminId, consentEvidence: r.evidence ?? null };
    const saved = await saveSubmission(db, r.input, { now, entry });
    ids.push(saved.profileId);
  }
  return { imported: ids.length, ids };
}
