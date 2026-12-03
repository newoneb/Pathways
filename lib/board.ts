// Live recruiting board (D-056). Two kinds of information, side by side:
//  - what each firm posted for a cycle (status, deadline, link), entered by an admin: public facts;
//  - what students tracked: per firm, cycle and stage, how many signed-in people reached it and in which
//    month. Built by recompute into stage_facts with no user ids; a figure appears only at K_MIN people,
//    and dates are shown by month (Eli's rule: exact dates private, months public).
import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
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
export async function buildStageFacts(db: Pick<Db, "select">): Promise<FactRow[]> {
  const apps = await db
    .select({ id: t.applications.id, userId: t.applications.userId, orgId: t.applications.orgId, cycle: t.applications.cycleYear, stage: t.applications.stage })
    .from(t.applications)
    .innerJoin(t.users, eq(t.users.id, t.applications.userId))
    .where(and(isNotNull(t.applications.orgId), isNotNull(t.users.verifiedAt)));
  if (!apps.length) return [];
  const events = await db.select({ applicationId: t.applicationEvents.applicationId, stage: t.applicationEvents.stage, on: t.applicationEvents.occurredOn }).from(t.applicationEvents).where(inArray(t.applicationEvents.applicationId, apps.map((a) => a.id)));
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

const TYPE_TRACK: Record<string, string> = { bank: "investment-banking", pe: "private-equity", vc: "venture-capital", hf: "hedge-funds", consulting: "management-consulting" };
const STATUS_ORDER: Record<string, number> = { open: 0, expected: 1, closed: 2 };

function monthLabel(m: string | null, thisYear: number): string | null {
  if (!m) return null;
  const [y, mm] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mm - 1, 1)).toLocaleString("en-US", { month: "long", timeZone: "UTC" }) + (y !== thisYear ? ` ${y}` : "");
}

/** The board for a cycle, optionally narrowed to a field (track slug) or a firm-name search. */
export async function board(db: Db, cycle: number, opts: { field?: string | null; q?: string | null; today?: string } = {}): Promise<BoardRow[]> {
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const posted = await db
    .select({ id: t.postings.id, orgId: t.postings.orgId, title: t.postings.title, status: t.postings.status, deadline: t.postings.deadline, opensOn: t.postings.opensOn, url: t.postings.url, track: t.tracks.name, trackSlug: t.tracks.slug })
    .from(t.postings)
    .leftJoin(t.tracks, eq(t.tracks.id, t.postings.trackId))
    .where(eq(t.postings.cycleYear, cycle))
    .orderBy(asc(t.postings.deadline));
  const facts = await db.select().from(t.stageFacts).where(eq(t.stageFacts.cycleYear, cycle));
  const trackedOrgs = facts.filter((f) => f.stage === TRACKING && f.month === null && f.people >= K_MIN).map((f) => f.orgId);
  const orgIds = [...new Set([...posted.map((p) => p.orgId), ...trackedOrgs])];
  if (!orgIds.length) return [];
  const orgs = new Map((await db.select({ id: t.orgs.id, name: t.orgs.name, slug: t.orgs.slug, type: t.orgs.type }).from(t.orgs).where(inArray(t.orgs.id, orgIds))).map((o) => [o.id, o]));

  const rows: BoardRow[] = orgIds.flatMap((orgId) => {
    const org = orgs.get(orgId);
    if (!org) return [];
    const of = facts.filter((f) => f.orgId === orgId);
    const total = (stage: string) => of.find((f) => f.stage === stage && f.month === null)?.people ?? 0;
    const peak = (stage: string) => of.filter((f) => f.stage === stage && f.month).sort((a, b) => b.people - a.people || a.month!.localeCompare(b.month!))[0]?.month ?? null;
    const stages = BOARD_STAGES.filter((s) => total(s.stage) >= K_MIN).map((s) => ({ stage: s.stage, label: s.label, band: bandCount(total(s.stage)), peakMonth: monthLabel(peak(s.stage), Number(today.slice(0, 4))) }));
    // A posting whose deadline has passed reads as closed, whatever was entered.
    const postings = posted
      .filter((p) => p.orgId === orgId)
      .map((p) => ({ id: p.id, title: p.title, status: p.status === "open" && p.deadline && p.deadline < today ? "closed" : p.status, deadline: p.deadline, opensOn: p.opensOn, url: p.url, track: p.track, trackSlug: p.trackSlug }));
    return [{ org, postings, tracking: total(TRACKING) >= K_MIN ? bandCount(total(TRACKING)) : null, stages }];
  });

  const q = opts.q?.trim().toLowerCase();
  const field = opts.field?.trim() || null;
  return rows
    .filter((r) => !q || r.org.name.toLowerCase().includes(q))
    .filter((r) => !field || r.postings.some((p) => p.trackSlug === field) || (!r.postings.some((p) => p.trackSlug) && TYPE_TRACK[r.org.type] === field))
    .sort((a, b) => {
      const sa = Math.min(...a.postings.map((p) => STATUS_ORDER[p.status] ?? 3), 3);
      const sb = Math.min(...b.postings.map((p) => STATUS_ORDER[p.status] ?? 3), 3);
      const da = a.postings.find((p) => p.status === "open" && p.deadline)?.deadline ?? "9999";
      const db_ = b.postings.find((p) => p.status === "open" && p.deadline)?.deadline ?? "9999";
      return sa - sb || da.localeCompare(db_) || b.stages.length - a.stages.length || a.org.name.localeCompare(b.org.name);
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
    return row ? { ok: true, id: row.id } : { ok: false, error: "Not found." };
  }
  const [row] = await db.insert(t.postings).values({ ...values, createdBy: adminId }).returning({ id: t.postings.id });
  return { ok: true, id: row.id };
}

export async function deletePosting(db: Db, id: number) {
  await db.delete(t.postings).where(eq(t.postings.id, id));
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
