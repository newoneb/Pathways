// Live recruiting board (D-056). Two kinds of information, side by side:
//  - what each firm posted for a cycle (status, deadline, link), entered by an admin: public facts;
//  - what students tracked: per firm, cycle and stage, how many signed-in people reached it and in which
//    month. Built by recompute into stage_facts with no user ids; a figure appears only at K_MIN people,
//    and dates are shown by month (Eli's rule: exact dates private, months public).
import { and, asc, eq, ilike, inArray, isNotNull, ne, or, sql } from "drizzle-orm";
import * as t from "../db/schema";
import { findOrAddOrg } from "./auto-match";
import type { Db } from "./db";
import { K_MIN, bandCount, type CountBand } from "./privacy";

/** The summer students are recruiting for now: from August, sophomores recruit for the summer after next. */
export function currentCycle(now = new Date()): number {
  return now.getUTCFullYear() + (now.getUTCMonth() >= 7 ? 2 : 1);
}

export const BOARD_STAGES = [
  { stage: "applied", label: "Applied" },
  { stage: "online_test", label: "Online tests" },
  { stage: "first_round", label: "First rounds" },
  { stage: "final_round", label: "Superdays" },
  { stage: "offer", label: "Offers" },
] as const;
const TRACKING = "tracking"; // anyone tracking the firm this cycle, at any stage
const REACHES: Record<string, string[]> = {
  // A later stage implies the earlier ones happened, even if the person didn't log them.
  applied: ["applied", "online_test", "first_round", "final_round", "offer", "accepted", "declined", "rejected"],
  online_test: ["online_test"],
  first_round: ["first_round"],
  final_round: ["final_round"],
  offer: ["offer", "accepted", "declined"],
};

type FactRow = { orgId: number; cycleYear: number; stage: string; month: string | null; people: number };

/** Counts for stage_facts from every signed-in (verified) person's tracked applications. */
export async function buildStageFacts(db: Pick<Db, "select">, opts: { includeSynthetic?: boolean } = {}): Promise<FactRow[]> {
  // Made-up people (dev fixtures, the demo cohort) count only when demo data is being shown (D-074).
  const real = opts.includeSynthetic ? undefined : sql`not exists (select 1 from profiles p where p.user_id = ${t.applications.userId} and p.is_synthetic)`;
  const apps = await db
    .select({ id: t.applications.id, userId: t.applications.userId, orgId: t.applications.orgId, cycle: t.applications.cycleYear, stage: t.applications.stage })
    .from(t.applications)
    .innerJoin(t.users, eq(t.users.id, t.applications.userId))
    .where(and(isNotNull(t.applications.orgId), isNotNull(t.users.verifiedAt), real));
  if (!apps.length) return [];
  const ids = apps.map((a) => a.id);
  const events: { applicationId: number; stage: string; on: string }[] = [];
  for (let i = 0; i < ids.length; i += 5000) {
    events.push(...(await db.select({ applicationId: t.applicationEvents.applicationId, stage: t.applicationEvents.stage, on: t.applicationEvents.occurredOn }).from(t.applicationEvents).where(inArray(t.applicationEvents.applicationId, ids.slice(i, i + 5000)))));
  }
  const evBy = new Map<number, { stage: string; on: string }[]>();
  for (const e of events) (evBy.get(e.applicationId) ?? evBy.set(e.applicationId, []).get(e.applicationId)!).push(e);

  // key → set of users; one person counts once per firm/cycle/stage(/month).
  const sets = new Map<string, Set<string>>();
  const add = (orgId: number, cycle: number, stage: string, month: string | null, user: string) => {
    const k = `${orgId}|${cycle}|${stage}|${month ?? ""}`;
    (sets.get(k) ?? sets.set(k, new Set()).get(k)!).add(user);
  };
  for (const a of apps) {
    const ev = evBy.get(a.id) ?? [];
    add(a.orgId!, a.cycle, TRACKING, null, a.userId);
    const reached = new Set([...ev.map((e) => e.stage), a.stage]);
    for (const { stage } of BOARD_STAGES) {
      if (!REACHES[stage].some((s) => reached.has(s as never))) continue;
      add(a.orgId!, a.cycle, stage, null, a.userId);
      // The month someone first logged this stage (or a stage implying it), when they logged one.
      const first = ev.filter((e) => REACHES[stage].includes(e.stage)).map((e) => e.on).sort()[0];
      if (first) add(a.orgId!, a.cycle, stage, first.slice(0, 7), a.userId);
    }
  }
  return [...sets].map(([k, users]) => {
    const [orgId, cycle, stage, month] = k.split("|");
    return { orgId: Number(orgId), cycleYear: Number(cycle), stage, month: month || null, people: users.size };
  });
}

export async function writeStageFacts(db: Pick<Db, "delete" | "insert">, rows: FactRow[]) {
  await db.delete(t.stageFacts);
  for (let i = 0; i < rows.length; i += 500) await db.insert(t.stageFacts).values(rows.slice(i, i + 500));
}

// ---------- Reading the board ----------
export type BoardStage = { stage: string; label: string; band: CountBand; peakMonth: string | null };
export type BoardRow = {
  org: { id: number; name: string; slug: string; type: string };
  postings: { id: number; title: string; status: string; deadline: string | null; opensOn: string | null; url: string | null; track: string | null; trackSlug: string | null }[];
  tracking: CountBand | null;
  stages: BoardStage[];
};

/** Filters on the board (D-068): each covers several career paths and the employer kinds that hire for them. */
export const BOARD_FIELDS: { key: string; label: string; tracks: string[]; types: string[] }[] = [
  { key: "", label: "All", tracks: [], types: [] },
  { key: "banking", label: "Banking", tracks: ["investment-banking", "sales-trading", "commercial-banking", "equity-research", "restructuring-advisory"], types: ["bank"] },
  { key: "investing", label: "Investing", tracks: ["private-equity", "growth-equity", "venture-capital", "hedge-funds", "asset-management", "private-credit", "family-office", "wealth-management"], types: ["pe", "vc", "hf", "asset_mgmt"] },
  { key: "quant", label: "Quant", tracks: ["quant-trading", "quant-research"], types: [] },
  { key: "consulting", label: "Consulting & accounting", tracks: ["management-consulting", "economic-consulting", "healthcare-consulting", "technology-consulting", "transaction-advisory", "accounting-audit", "tax"], types: ["consulting", "econ", "accounting"] },
  { key: "business", label: "Business", tracks: ["corporate-finance", "corporate-development", "strategy-operations", "marketing", "brand-management", "supply-chain-operations", "hr-recruiting", "corporate-rotational-programs", "business-development", "tech-sales", "chief-of-staff", "actuarial-insurance", "insurance-underwriting", "risk-management"], types: ["corp", "insurance"] },
  { key: "software", label: "Software", tracks: ["big-tech-swe", "cybersecurity"], types: ["tech", "startup"] },
  { key: "data", label: "Data & AI", tracks: ["data-science", "machine-learning-ai", "data-analytics"], types: [] },
  { key: "product", label: "Product & design", tracks: ["product-management", "product-design-ux", "graphic-design"], types: [] },
  { key: "engineering", label: "Engineering & energy", tracks: ["electrical-engineering", "mechanical-aerospace-engineering", "civil-environmental-engineering", "chemical-engineering", "industrial-manufacturing-engineering", "architecture", "urban-planning", "energy-climate"], types: ["engineering", "energy"] },
  { key: "realestate", label: "Real estate", tracks: ["real-estate", "real-estate-development", "real-estate-brokerage-leasing", "real-estate-asset-management"], types: ["real_estate"] },
  { key: "health", label: "Health & science", tracks: ["med-school", "residency", "nursing", "public-health", "clinical-research", "healthcare-administration", "biotech-pharma", "scientific-research", "academic-research"], types: ["health", "pharma"] },
  { key: "law", label: "Law & policy", tracks: ["big-law", "law-school", "judicial-clerkship", "public-interest-law", "compliance", "paralegal", "public-policy-government", "federal-reserve-central-banking", "capitol-hill-politics", "foreign-service-diplomacy", "intelligence-national-security", "nonprofit-social-impact"], types: ["law", "gov", "nonprofit"] },
  { key: "media", label: "Media & sports", tracks: ["journalism", "publishing-editorial", "film-tv", "talent-agencies", "pr-communications", "sports-business", "marketing"], types: ["media"] },
];
const STATUS_ORDER: Record<string, number> = { open: 0, expected: 1, closed: 2 };

function monthLabel(m: string | null, thisYear: number): string | null {
  if (!m) return null;
  const [y, mm] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mm - 1, 1)).toLocaleString("en-US", { month: "long", timeZone: "UTC" }) + (y !== thisYear ? ` ${y}` : "");
}

// The cycle's postings, stage facts and firms, kept for a few minutes per server instance (D-075). Every view
// of the home page and /live used to read every posting of the cycle; the watcher updates them hourly and
// stage facts change only at a recompute, so a short cache shows the same board for a fraction of the reads.
// Writers in this process call forgetBoard(); other instances catch up within BOARD_TTL_MS.
const BOARD_TTL_MS = 5 * 60 * 1000;
type BoardBase = Awaited<ReturnType<typeof readBoardBase>>;
const boardHolder = globalThis as unknown as { __exitsBoard?: WeakMap<object, Map<number, { at: number; gen: number; base: Promise<BoardBase> }>>; __exitsBoardGen?: number };
const boardCache = (boardHolder.__exitsBoard ??= new WeakMap());

/** Drops cached boards in this server instance, after a posting or stage-fact write. */
export function forgetBoard() {
  boardHolder.__exitsBoardGen = (boardHolder.__exitsBoardGen ?? 0) + 1;
}

async function readBoardBase(db: Db, cycle: number) {
  const posted = await db
    .select({ id: t.postings.id, orgId: t.postings.orgId, title: t.postings.title, status: t.postings.status, deadline: t.postings.deadline, opensOn: t.postings.opensOn, url: t.postings.url, track: t.tracks.name, trackSlug: t.tracks.slug })
    .from(t.postings)
    .leftJoin(t.tracks, eq(t.tracks.id, t.postings.trackId))
    .where(eq(t.postings.cycleYear, cycle))
    .orderBy(asc(t.postings.deadline));
  const facts = await db.select().from(t.stageFacts).where(eq(t.stageFacts.cycleYear, cycle));
  const trackedOrgs = facts.filter((f) => f.stage === TRACKING && f.month === null && f.people >= K_MIN).map((f) => f.orgId);
  const orgs = await boardOrgs(db, [...new Set([...posted.map((p) => p.orgId), ...trackedOrgs])]);
  return { posted, facts, trackedOrgs, orgs };
}

async function boardOrgs(db: Db, ids: number[]) {
  const out = new Map<number, { id: number; name: string; slug: string; type: string; aliases: string[] | null }>();
  for (let i = 0; i < ids.length; i += 1000) {
    for (const o of await db.select({ id: t.orgs.id, name: t.orgs.name, slug: t.orgs.slug, type: t.orgs.type, aliases: t.orgs.aliases }).from(t.orgs).where(inArray(t.orgs.id, ids.slice(i, i + 1000)))) out.set(o.id, o);
  }
  return out;
}

function boardBase(db: Db, cycle: number): Promise<BoardBase> {
  const gen = boardHolder.__exitsBoardGen ?? 0;
  const byCycle = boardCache.get(db) ?? boardCache.set(db, new Map()).get(db)!;
  const hit = byCycle.get(cycle);
  if (hit && hit.gen === gen && Date.now() - hit.at < BOARD_TTL_MS) return hit.base;
  const base = readBoardBase(db, cycle);
  byCycle.set(cycle, { at: Date.now(), gen, base });
  base.catch(() => byCycle.delete(cycle));
  return base;
}

/** The board for a cycle, optionally narrowed to a field (track slug) or a firm-name search. */
export async function board(db: Db, cycle: number, opts: { field?: string | null; q?: string | null; today?: string } = {}): Promise<BoardRow[]> {
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const { posted, facts, trackedOrgs, orgs: baseOrgs } = await boardBase(db, cycle);
  const q = opts.q?.trim().toLowerCase() || null;
  // A search also finds firms with nothing posted yet, so anyone can track or follow them (D-068).
  const searched = q
    ? (
        await db
          .select({ id: t.orgs.id })
          .from(t.orgs)
          .where(and(ne(t.orgs.source, "auto"), or(ilike(t.orgs.name, `%${q.replace(/[%_\\]/g, "")}%`), sql`exists (select 1 from unnest(${t.orgs.aliases}) a where lower(a) = ${q})`)))
          .orderBy(sql`length(${t.orgs.name})`)
          .limit(12)
      ).map((o) => o.id)
    : [];
  const orgIds = [...new Set([...posted.map((p) => p.orgId), ...trackedOrgs, ...searched])];
  if (!orgIds.length) return [];
  const missing = searched.filter((id) => !baseOrgs.has(id));
  const orgs = missing.length ? new Map([...baseOrgs, ...(await boardOrgs(db, missing))]) : baseOrgs;
  const postedBy = new Map<number, typeof posted>();
  for (const p of posted) (postedBy.get(p.orgId) ?? postedBy.set(p.orgId, []).get(p.orgId)!).push(p);
  const factsBy = new Map<number, typeof facts>();
  for (const f of facts) (factsBy.get(f.orgId) ?? factsBy.set(f.orgId, []).get(f.orgId)!).push(f);

  const rows: (BoardRow & { aliases: string[] })[] = orgIds.flatMap((orgId) => {
    const o = orgs.get(orgId);
    if (!o) return [];
    const of = factsBy.get(orgId) ?? [];
    const total = (stage: string) => of.find((f) => f.stage === stage && f.month === null)?.people ?? 0;
    const peak = (stage: string) => of.filter((f) => f.stage === stage && f.month).sort((a, b) => b.people - a.people || a.month!.localeCompare(b.month!))[0]?.month ?? null;
    const stages = BOARD_STAGES.filter((s) => total(s.stage) >= K_MIN).map((s) => ({ stage: s.stage, label: s.label, band: bandCount(total(s.stage)), peakMonth: monthLabel(peak(s.stage), Number(today.slice(0, 4))) }));
    // A posting whose deadline has passed reads as closed, whatever was entered. Open ones first, newest first.
    // The same role posted once per city shows once.
    const seenTitles = new Set<string>();
    const postings = (postedBy.get(orgId) ?? [])
      .map((p) => ({ id: p.id, title: p.title, status: p.status === "open" && p.deadline && p.deadline < today ? "closed" : p.status, deadline: p.deadline, opensOn: p.opensOn, url: p.url, track: p.track, trackSlug: p.trackSlug }))
      .sort((a, b) => (STATUS_ORDER[a.status] ?? 3) - (STATUS_ORDER[b.status] ?? 3) || (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") || (b.opensOn ?? "").localeCompare(a.opensOn ?? ""))
      .filter((p) => {
        const key = p.title.toLowerCase().replace(/\s+/g, " ").trim();
        return seenTitles.has(key) ? false : (seenTitles.add(key), true);
      });
    return [{ org: { id: o.id, name: o.name, slug: o.slug, type: o.type }, aliases: o.aliases ?? [], postings, tracking: total(TRACKING) >= K_MIN ? bandCount(total(TRACKING)) : null, stages }];
  });

  const group = BOARD_FIELDS.find((f) => f.key === (opts.field?.trim() ?? "")) ?? BOARD_FIELDS[0];
  // In a field, a firm shows only its postings in that field (a bank's software internships aren't banking).
  const fits = (p: BoardRow["postings"][number], type: string) => (p.trackSlug ? group.tracks.includes(p.trackSlug) : group.types.includes(type));
  const inGroup = (r: BoardRow) => !group.key || (r.postings.length ? r.postings.some((p) => fits(p, r.org.type)) : group.types.includes(r.org.type));
  const latest = (r: BoardRow) => r.postings.find((p) => p.status === "open")?.opensOn ?? "";
  return rows
    .filter((r) => !q || r.org.name.toLowerCase().includes(q) || r.aliases.some((a) => a.toLowerCase() === q))
    .filter(inGroup)
    .map(({ aliases: _a, ...r }) => (group.key ? { ...r, postings: r.postings.filter((p) => fits(p, r.org.type)) } : r))
    .sort((a, b) => {
      const sa = Math.min(...a.postings.map((p) => STATUS_ORDER[p.status] ?? 3), 3);
      const sb = Math.min(...b.postings.map((p) => STATUS_ORDER[p.status] ?? 3), 3);
      const da = a.postings.find((p) => p.status === "open" && p.deadline)?.deadline ?? "9999";
      const db_ = b.postings.find((p) => p.status === "open" && p.deadline)?.deadline ?? "9999";
      return sa - sb || da.localeCompare(db_) || b.stages.length - a.stages.length || latest(b).localeCompare(latest(a)) || a.org.name.localeCompare(b.org.name);
    });
}

/** Days until a date (UTC), for "closes in 3 days". */
export function daysUntil(date: string, today = new Date().toISOString().slice(0, 10)): number {
  return Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
}

// ---------- Admin: postings ----------
export const POSTING_STATUSES = ["expected", "open", "closed"] as const;

export async function savePosting(
  db: Db,
  adminId: string,
  f: { id?: number | null; orgName: string; orgId?: number | null; trackId?: number | null; cycleYear: number; title: string; url?: string | null; status: string; opensOn?: string | null; deadline?: string | null; note?: string | null },
): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  const isDate = (v: string | null | undefined) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v);
  if (!(POSTING_STATUSES as readonly string[]).includes(f.status)) return { ok: false, error: "Pick a status." };
  if (!f.title.trim()) return { ok: false, error: "Add the program's title." };
  if (!Number.isInteger(f.cycleYear) || f.cycleYear < 2020 || f.cycleYear > 2100) return { ok: false, error: "Cycle year looks wrong." };
  if (!isDate(f.opensOn) || !isDate(f.deadline)) return { ok: false, error: "Dates must look like 2026-12-14." };
  if (f.url && !/^https:\/\/[^\s]+$/.test(f.url)) return { ok: false, error: "The link must start with https://." };
  const orgId = f.orgId ?? (await findOrAddOrg(db, f.orgName, null));
  if (!orgId) return { ok: false, error: "Add the firm." };
  const values = { orgId, trackId: f.trackId ?? null, cycleYear: f.cycleYear, title: f.title.trim().slice(0, 160), url: f.url || null, status: f.status, opensOn: f.opensOn || null, deadline: f.deadline || null, note: f.note?.slice(0, 300) || null, updatedAt: new Date() };
  if (f.id) {
    const [row] = await db.update(t.postings).set(values).where(eq(t.postings.id, f.id)).returning({ id: t.postings.id });
    forgetBoard();
    return row ? { ok: true, id: row.id } : { ok: false, error: "Not found." };
  }
  const [row] = await db.insert(t.postings).values({ ...values, createdBy: adminId }).returning({ id: t.postings.id });
  forgetBoard();
  return { ok: true, id: row.id };
}

export async function deletePosting(db: Db, id: number) {
  await db.delete(t.postings).where(eq(t.postings.id, id));
  forgetBoard();
}

export async function postingsForAdmin(db: Db, cycle: number) {
  return db
    .select({ id: t.postings.id, org: t.orgs.name, orgId: t.postings.orgId, title: t.postings.title, status: t.postings.status, deadline: t.postings.deadline, opensOn: t.postings.opensOn, url: t.postings.url, trackId: t.postings.trackId })
    .from(t.postings)
    .innerJoin(t.orgs, eq(t.orgs.id, t.postings.orgId))
    .where(eq(t.postings.cycleYear, cycle))
    .orderBy(asc(t.orgs.name));
}

// ---------- Tracking a firm from the board ----------
/** Adds the firm to the person's tracker for this cycle (once), as "interested". */
export async function trackFromBoard(db: Db, userId: string, orgId: number, cycle: number): Promise<"added" | "already"> {
  const [have] = await db.select({ id: t.applications.id }).from(t.applications).where(and(eq(t.applications.userId, userId), eq(t.applications.orgId, orgId), eq(t.applications.cycleYear, cycle)));
  if (have) return "already";
  const [org] = await db.select({ name: t.orgs.name, type: t.orgs.type }).from(t.orgs).where(eq(t.orgs.id, orgId));
  if (!org) throw new Error("Unknown firm");
  const [post] = await db.select({ trackId: t.postings.trackId }).from(t.postings).where(and(eq(t.postings.orgId, orgId), eq(t.postings.cycleYear, cycle))).limit(1);
  const today = new Date().toISOString().slice(0, 10);
  const [row] = await db.insert(t.applications).values({ userId, orgId, orgName: org.name, trackId: post?.trackId ?? null, cycleYear: cycle, stage: "interested", stageOn: today }).returning({ id: t.applications.id });
  await db.insert(t.applicationEvents).values({ applicationId: row.id, stage: "interested", occurredOn: today });
  return "added";
}
