// Opening watcher (D-068): fills the live board automatically, the way trackers like Trackr and Simplify do,
// by checking employers' job boards every hour and noticing when a new internship appears.
//
// Two kinds of source, both public and meant to be read by other sites:
//  1. Employers' own job boards on Greenhouse, Lever, Ashby, SmartRecruiters and Workable, read through each
//     system's documented public job-board API (the same feeds job sites syndicate). Internship postings become
//     board postings; a posting that disappears from the feed is marked closed. Boards come from a seed list,
//     from an admin, or from discovery (trying an employer's name on Greenhouse and checking the board's name).
//  2. The community internship list kept on GitHub by Pitt CSC and Simplify (updated hourly, links straight to
//     each employer's application page).
// Nothing here reads sites that need a login, and no career site is scraped: Workday, Oracle and Taleo career
// sites (most big banks) have no public feed, so those firms rely on the community list and on admin entries.
import { and, eq, inArray, isNull, like, lt, ne, notInArray, or, sql } from "drizzle-orm";
import * as t from "../db/schema";
import { currentCycle, forgetBoard } from "./board";
import type { Db } from "./db";
import type { Fetcher } from "./official";
import { orgTypeFromName } from "./roles";
import { slugify } from "./slug";
import { trackFrom } from "./track-match";

export const JOB_KINDS = ["greenhouse", "lever", "ashby", "smartrecruiters", "workable"] as const;
export type JobKind = (typeof JOB_KINDS)[number];
export type FoundJob = { id: string; title: string; url: string; location: string; published: string | null; deadline: string | null };

const day = (v: unknown): string | null => {
  if (typeof v === "number" && Number.isFinite(v)) return new Date(v).toISOString().slice(0, 10);
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  return null;
};
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function feedUrl(kind: JobKind, token: string): string {
  const k = encodeURIComponent(token);
  switch (kind) {
    case "greenhouse":
      return `https://boards-api.greenhouse.io/v1/boards/${k}/jobs`;
    case "lever":
      return `https://api.lever.co/v0/postings/${k}?mode=json`;
    case "ashby":
      return `https://api.ashbyhq.com/posting-api/job-board/${k}`;
    case "smartrecruiters":
      return `https://api.smartrecruiters.com/v1/companies/${k}/postings?limit=100`;
    case "workable":
      return `https://apply.workable.com/api/v1/widget/accounts/${k}`;
  }
}

/** Reads one job-board API response into a common shape. */
export function parseFeed(kind: JobKind, token: string, json: unknown): FoundJob[] {
  const o = (json ?? {}) as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
  switch (kind) {
    case "greenhouse":
      return list(o.jobs).map((j) => ({
        id: String(j.id ?? ""),
        title: str(j.title),
        url: str(j.absolute_url),
        location: str((j.location as Record<string, unknown> | undefined)?.name),
        published: day(j.first_published) ?? day(j.updated_at),
        deadline: day(j.application_deadline),
      }));
    case "lever":
      return list(json).map((j) => {
        const c = (j.categories ?? {}) as Record<string, unknown>;
        return { id: str(j.id), title: str(j.text), url: str(j.hostedUrl), location: [str(c.location), str(j.country)].filter(Boolean).join(", "), published: day(j.createdAt), deadline: null };
      });
    case "ashby":
      return list(o.jobs)
        .filter((j) => j.isListed !== false)
        .map((j) => {
          const addr = ((j.address as Record<string, unknown> | undefined)?.postalAddress ?? {}) as Record<string, unknown>;
          return { id: str(j.id), title: str(j.title), url: str(j.jobUrl), location: [str(j.location), str(addr.addressCountry)].filter(Boolean).join(", "), published: day(j.publishedAt), deadline: null };
        });
    case "smartrecruiters":
      return list(o.content).map((j) => {
        const l = (j.location ?? {}) as Record<string, unknown>;
        return { id: str(j.id), title: str(j.name), url: `https://jobs.smartrecruiters.com/${encodeURIComponent(token)}/${str(j.id)}`, location: [str(l.city), str(l.country)].filter(Boolean).join(", "), published: day(j.releasedDate), deadline: null };
      });
    case "workable":
      return list(o.jobs).map((j) => ({ id: str(j.shortcode), title: str(j.title), url: str(j.url) || str(j.application_url), location: [str(j.city), str(j.country)].filter(Boolean).join(", "), published: day(j.published_on) ?? day(j.created_at), deadline: null }));
  }
}

// ---------- Which postings belong on the board ----------

const EARLY = /\b(intern|interns|internship|internships|co-?op|externship|summer (analyst|associate|scholar|program|programme|fellow)|summer 20\d{2}|20\d{2} summer)\b/i;
const NOT_EARLY = /\b(recruiter|recruiting coordinator|university recruiting|campus recruiting|internship program (manager|coordinator|lead)|instructor|experienced professionals?|coffee chats?|off-?cycle|fall|autumn|winter|spring|part[- ]time|alumni)\b/i;
const NON_US =
  /\b(hong kong|japan|tokyo|uk|united kingdom|london|england|scotland|edinburgh|singapore|india|bengaluru|bangalore|mumbai|hyderabad|pune|gurugram|sydney|melbourne|australia|paris|france|germany|frankfurt|munich|berlin|dublin|ireland|zurich|geneva|switzerland|amsterdam|netherlands|dubai|abu dhabi|uae|toronto|vancouver|montreal|canada|shanghai|beijing|shenzhen|china|seoul|korea|taiwan|taipei|emea|apac|europe|warsaw|krakow|poland|madrid|barcelona|spain|milan|italy|stockholm|sweden|copenhagen|denmark|oslo|tel aviv|israel|são paulo|sao paulo|brazil|mexico|bucharest|romania|prague|budapest|lisbon|portugal|luxembourg|brussels|belgium|vienna|austria|manila|philippines|vietnam|jakarta|malaysia|kuala lumpur|bangkok|thailand|new zealand|south africa|nigeria|kenya|argentina|chile|colombia)\b/i;

/** An internship or summer program, not an experienced hire, an event or an off-cycle term. */
export const earlyCareer = (title: string) => EARLY.test(title) && !NOT_EARLY.test(title);
const US = /\b(united states|usa|u\.s\.|us|new york|chicago|boston|san francisco|remote - us|us remote)\b/i;
/** Outside the U.S. (the board is for U.S. recruiting for now): a title naming a foreign office, or only foreign locations. */
export const outsideUs = (title: string, location = "") => (NON_US.test(title) && !US.test(title)) || (NON_US.test(location) && !US.test(location));

/** The summer a posting is for: a year in the title if it's this year or the next two, else the next summer. */
export function summerOf(title: string, today: string): number | null {
  const now = Number(today.slice(0, 4));
  const years = [...title.matchAll(/\b(20\d{2})\b/g)].map((m) => Number(m[1])).filter((y) => y >= now && y <= now + 2);
  if (years.length) return Math.max(...years);
  if ([...title.matchAll(/\b(20\d{2})\b/g)].length) return null; // a past year: an old posting
  const month = Number(today.slice(5, 7));
  return month <= 5 ? now : now + 1;
}

const TYPE_TRACK: Record<string, string> = { bank: "investment-banking", pe: "private-equity", hf: "hedge-funds", vc: "venture-capital", asset_mgmt: "asset-management", consulting: "management-consulting", econ: "economic-consulting", accounting: "accounting-audit", law: "big-law", real_estate: "real-estate", insurance: "actuarial-insurance", tech: "big-tech-swe", startup: "big-tech-swe" };
export function trackOfPosting(title: string, orgType: string | null): string | null {
  return trackFrom(title) ?? (orgType ? (TYPE_TRACK[orgType] ?? null) : null);
}

// ---------- Saving postings ----------

type Incoming = { externalId: string; orgId: number; title: string; url: string | null; open: boolean; opensOn: string | null; deadline: string | null; cycle: number; track: string | null };

/**
 * Adds new postings, refreshes ones still listed, and closes ones from the same feed that are gone.
 * Batched so a few thousand postings take a handful of queries.
 */
export async function savePostings(db: Db, prefix: string, items: Incoming[], now = new Date()): Promise<{ added: number; closed: number; reopened: number }> {
  const trackIds = new Map((await db.select({ id: t.tracks.id, slug: t.tracks.slug }).from(t.tracks)).map((x) => [x.slug, x.id]));
  const existing = new Map((await db.select({ id: t.postings.id, externalId: t.postings.externalId, status: t.postings.status, trackId: t.postings.trackId }).from(t.postings).where(like(t.postings.externalId, `${prefix}%`))).map((p) => [p.externalId!, p]));
  const seen: string[] = [];
  const inserts: (typeof t.postings.$inferInsert)[] = [];
  const refiled = new Map<number | null, number[]>(); // postings whose career path the current rules read differently
  let reopened = 0;
  const unique = new Map(items.map((i) => [i.externalId, i]));
  for (const i of unique.values()) {
    const ex = existing.get(i.externalId);
    if (!ex) {
      if (!i.open) continue; // never add something already closed
      inserts.push({ orgId: i.orgId, trackId: i.track ? (trackIds.get(i.track) ?? null) : null, cycleYear: i.cycle, title: i.title.slice(0, 160), url: i.url, status: "open", opensOn: i.opensOn, deadline: i.deadline, externalId: i.externalId, lastSeenAt: now });
      continue;
    }
    if (!i.open) continue; // listed as closed: let the sweep below close it
    seen.push(i.externalId);
    const trackId = i.track ? (trackIds.get(i.track) ?? null) : null;
    if (trackId !== ex.trackId) (refiled.get(trackId) ?? refiled.set(trackId, []).get(trackId)!).push(ex.id);
    if (ex.status === "closed") {
      await db.update(t.postings).set({ status: "open", updatedAt: now, lastSeenAt: now }).where(eq(t.postings.id, ex.id));
      reopened++;
    }
  }
  for (let k = 0; k < inserts.length; k += 400) await db.insert(t.postings).values(inserts.slice(k, k + 400)).onConflictDoNothing();
  for (let k = 0; k < seen.length; k += 1000) await db.update(t.postings).set({ lastSeenAt: now }).where(inArray(t.postings.externalId, seen.slice(k, k + 1000)));
  for (const [trackId, ids] of refiled) for (let k = 0; k < ids.length; k += 1000) await db.update(t.postings).set({ trackId }).where(inArray(t.postings.id, ids.slice(k, k + 1000)));
  // Anything from this feed not seen in this run has been taken down: closed.
  const closed = await db
    .update(t.postings)
    .set({ status: "closed", updatedAt: now })
    .where(and(like(t.postings.externalId, `${prefix}%`), ne(t.postings.status, "closed"), or(isNull(t.postings.lastSeenAt), lt(t.postings.lastSeenAt, now))))
    .returning({ id: t.postings.id });
  forgetBoard();
  return { added: inserts.length, closed: closed.length, reopened };
}

// ---------- Employers' job boards ----------

const nameKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(the|and|inc|llc|lp|llp|ltd|corp|corporation|co|company|group|holdings?|partners|capital|management|advisors|associates|careers|jobs|us|usa|americas|global|international)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
/** Does a job board's own name belong to this employer? Same name once legal and generic words are set aside. */
export function sameEmployer(boardName: string, orgName: string, aliases: string[] = []): boolean {
  const b = nameKey(boardName);
  return Boolean(b) && [orgName, ...aliases].some((n) => nameKey(n) === b);
}

export async function syncSource(db: Db, fetcher: Fetcher, src: { id: number; orgId: number; kind: string; token: string; lastCheckedAt: Date | null }, today: string): Promise<string> {
  const mark = (status: string, enabled = true) => db.update(t.jobSources).set({ lastCheckedAt: new Date(), lastStatus: status.slice(0, 200), enabled }).where(eq(t.jobSources.id, src.id));
  try {
    return await readSource(db, fetcher, src, today, mark);
  } catch (err) {
    // Recorded, so a board that keeps failing moves to the back of the queue instead of blocking the rest.
    await mark(`failed: ${err instanceof Error ? err.message : String(err)}`).catch(() => undefined);
    return "failed";
  }
}

async function readSource(db: Db, fetcher: Fetcher, src: { id: number; orgId: number; kind: string; token: string; lastCheckedAt: Date | null }, today: string, mark: (status: string, enabled?: boolean) => Promise<unknown>): Promise<string> {
  const kind = src.kind as JobKind;
  const [org] = await db.select({ name: t.orgs.name, aliases: t.orgs.aliases, type: t.orgs.type }).from(t.orgs).where(eq(t.orgs.id, src.orgId));
  if (!org) return "no employer";
  // The first time a Greenhouse board is read, check it is really this employer's.
  if (kind === "greenhouse" && !src.lastCheckedAt) {
    const meta = await fetcher(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(src.token)}`);
    if (meta.ok) {
      const name = str(((await meta.json()) as Record<string, unknown>).name);
      if (name && !sameEmployer(name, org.name, org.aliases)) {
        await mark(`turned off: this board belongs to "${name}"`, false);
        return "name mismatch";
      }
    }
  }
  const res = await fetcher(feedUrl(kind, src.token));
  if (!res.ok) {
    await mark(`HTTP ${res.status}`);
    return `HTTP ${res.status}`;
  }
  const jobs = parseFeed(kind, src.token, await res.json());
  const items: Incoming[] = [];
  for (const j of jobs) {
    if (!j.id || !j.title || !earlyCareer(j.title) || outsideUs(j.title, j.location)) continue;
    const cycle = summerOf(j.title, today);
    if (!cycle) continue;
    items.push({ externalId: `${kind}:${src.token}:${j.id}`, orgId: src.orgId, title: j.title, url: /^https:\/\//.test(j.url) ? j.url : null, open: true, opensOn: j.published ?? today, deadline: j.deadline && j.deadline >= today ? j.deadline : null, cycle, track: trackOfPosting(j.title, org.type) });
  }
  const r = await savePostings(db, `${kind}:${src.token}:`, items);
  await mark(`ok: ${items.length} internships of ${jobs.length} jobs`);
  return `+${r.added} -${r.closed}`;
}

/** Reads the boards checked longest ago until the time budget runs out. */
export async function syncBoards(db: Db, fetcher: Fetcher, budgetMs: number, today: string): Promise<string> {
  const started = Date.now();
  const sources = await db.select().from(t.jobSources).where(eq(t.jobSources.enabled, true)).orderBy(sql`${t.jobSources.lastCheckedAt} asc nulls first`).limit(200);
  const results: { name: string; r: string }[] = [];
  for (let i = 0; i < sources.length && Date.now() - started < budgetMs; i += 6) {
    const batch = sources.slice(i, i + 6);
    results.push(...(await Promise.all(batch.map(async (s) => ({ name: `${s.kind}:${s.token}`, r: await syncSource(db, fetcher, s, today) })))));
  }
  // One line: details per board are on /admin/sources.
  const counts = results.map((x) => x.r.match(/^\+(\d+) -(\d+)$/));
  const added = counts.reduce((n, m) => n + Number(m?.[1] ?? 0), 0);
  const closed = counts.reduce((n, m) => n + Number(m?.[2] ?? 0), 0);
  const failed = results.filter((_, i) => !counts[i]);
  return `${results.length} of ${sources.length} boards read: +${added} new, ${closed} closed${failed.length ? `; ${failed.length} not read (${failed.slice(0, 3).map((x) => `${x.name} ${x.r}`).join(", ")}${failed.length > 3 ? ", …" : ""})` : ""}`;
}

/** Board names worth trying for an employer: "Jane Street" → janestreet, jane-street, jane. */
export function candidateTokens(name: string): string[] {
  const words = name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w && !["the", "inc", "llc", "lp", "llp", "ltd", "corp", "corporation", "co", "company"].includes(w));
  if (!words.length) return [];
  const core = words.filter((w) => !["group", "holdings", "and"].includes(w));
  return [...new Set([core.join(""), core.join("-"), words.join(""), core.length > 1 && core[0].length >= 4 ? core[0] : ""].filter((x) => x.length >= 3))];
}

/**
 * Looks for job boards of employers that have none yet, a few per run, most-followed first. Only Greenhouse is
 * tried, because its API returns the board's name, which is checked against the employer's before saving.
 */
export async function discoverBoards(db: Db, fetcher: Fetcher, limit: number, budgetMs: number): Promise<string[]> {
  const started = Date.now();
  const monthAgo = new Date(Date.now() - 30 * 864e5);
  const priority = sql`case when ${t.orgs.id} in (select org_id from alerts) then 0 when ${t.orgs.id} in (select org_id from applications where org_id is not null) then 1 when ${t.orgs.type} in ('bank','pe','hf','vc','asset_mgmt','consulting','econ','accounting','law','real_estate','insurance') then 2 else 3 end`;
  const orgs = await db
    .select({ id: t.orgs.id, name: t.orgs.name, aliases: t.orgs.aliases })
    .from(t.orgs)
    .leftJoin(t.boardDiscovery, eq(t.boardDiscovery.orgId, t.orgs.id))
    .where(
      and(
        inArray(t.orgs.source, ["curated", "sec"]),
        notInArray(t.orgs.type, ["school", "gov", "other"]),
        sql`${t.orgs.id} not in (select org_id from job_sources)`,
        or(isNull(t.boardDiscovery.orgId), lt(t.boardDiscovery.checkedAt, monthAgo)),
        sql`${t.orgs.name} not like '%(unlisted)%'`,
      ),
    )
    .orderBy(priority, t.orgs.name)
    .limit(limit);
  const out: string[] = [];
  for (const o of orgs) {
    if (Date.now() - started > budgetMs) break;
    let found: string | null = null;
    for (const token of candidateTokens(o.name).slice(0, 3)) {
      const res = await fetcher(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}`).catch(() => null);
      if (!res?.ok) continue;
      const name = str(((await res.json().catch(() => ({}))) as Record<string, unknown>).name);
      if (name && sameEmployer(name, o.name, o.aliases)) {
        found = token;
        break;
      }
    }
    if (found) {
      await db.insert(t.jobSources).values({ orgId: o.id, kind: "greenhouse", token: found, found: "discovered" }).onConflictDoNothing();
      out.push(`${o.name} → greenhouse:${found}`);
    }
    await db
      .insert(t.boardDiscovery)
      .values({ orgId: o.id, checkedAt: new Date(), found: Boolean(found) })
      .onConflictDoUpdate({ target: t.boardDiscovery.orgId, set: { checkedAt: new Date(), found: Boolean(found) } });
  }
  return out;
}

// ---------- The community internship list ----------

/** The list's repository is renamed each year ("Summer2027-Internships"); its data file is read raw from GitHub. */
export const listUrl = (summer: number) => `https://raw.githubusercontent.com/SimplifyJobs/Summer${summer}-Internships/dev/.github/scripts/listings.json`;
export const LIST_CREDIT = { name: "Pitt CSC & Simplify internship list", url: "https://github.com/SimplifyJobs" };

type Listing = { id?: string; company_name?: string; title?: string; url?: string; active?: boolean; is_visible?: boolean; terms?: string[]; locations?: string[]; date_posted?: number; category?: string };
const CATEGORY_TRACK: Record<string, string> = { Software: "big-tech-swe", "Software Engineering": "big-tech-swe", "AI/ML/Data": "data-science", "Data Science, AI & Machine Learning": "data-science", Hardware: "electrical-engineering", Product: "product-management", "Product Management": "product-management", Quant: "quant-trading", "Quantitative Finance": "quant-trading" };

/**
 * The career path for a listing: its title, unless the title only says "research" and the list files it under a
 * field (an industry "Research Intern" at Nvidia is machine learning, not academia).
 */
export function listTrack(title: string, category = ""): string | null {
  const fromTitle = trackFrom(title);
  const fromCategory = CATEGORY_TRACK[category] ?? null;
  if (fromCategory === "quant-trading" && fromTitle === "sales-trading") return "quant-trading"; // prop shops' "Trading Intern"
  if (fromTitle && !(fromCategory && (fromTitle === "academic-research" || fromTitle === "scientific-research"))) return fromTitle;
  if (fromCategory === "data-science" && /research/i.test(title)) return "machine-learning-ai";
  return fromCategory ?? fromTitle;
}

const STATES = new Set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR".split(" "));
const inUs = (loc: string) => STATES.has(loc.trim().slice(-2)) && /, [A-Z]{2}$/.test(loc.trim()) || /remote in usa|united states|\busa\b/i.test(loc);

/** Listings for the given summers, active or not (inactive ones close postings we already have). */
export function parseListings(json: unknown, summers: number[]): (Listing & { summer: number })[] {
  if (!Array.isArray(json)) return [];
  const out: (Listing & { summer: number })[] = [];
  for (const l of json as Listing[]) {
    if (!l || !l.id || !l.company_name || !l.title || l.is_visible === false) continue;
    const summer = summers.find((s) => (l.terms ?? []).includes(`Summer ${s}`));
    if (!summer) continue;
    const locations = l.locations ?? [];
    if (outsideUs(l.title, "") || (locations.length && !locations.some(inUs) && outsideUs("", locations.join(" / ")))) continue;
    out.push({ ...l, summer });
  }
  return out;
}

/** Finds employers by name or alias; adds the ones we don't have (kept out of public search, D-055). */
async function orgIdsFor(db: Db, names: { name: string; type: string }[]): Promise<Map<string, { id: number; type: string }>> {
  const key = (s: string) => (nameKey(s.replace(/\([^)]*\)/g, " ")) || s.toLowerCase()).replace(/ /g, "");
  const all = await db.select({ id: t.orgs.id, name: t.orgs.name, aliases: t.orgs.aliases, type: t.orgs.type, source: t.orgs.source }).from(t.orgs);
  const byKey = new Map<string, { id: number; type: string }>();
  for (const o of all.sort((a, b) => (a.source === "curated" ? -1 : 0) - (b.source === "curated" ? -1 : 0))) {
    for (const n of [o.name, ...(o.aliases ?? [])]) if (!byKey.has(key(n))) byKey.set(key(n), { id: o.id, type: o.type });
  }
  const missing = [...new Map(names.filter((n) => !byKey.has(key(n.name))).map((n) => [key(n.name), n])).values()];
  const rows = missing
    .map((n) => ({ name: n.name.trim().slice(0, 120), slug: slugify(n.name), type: n.type as never, source: "auto" as const }))
    .filter((r) => r.slug && r.name.length >= 2);
  for (let k = 0; k < rows.length; k += 400) await db.insert(t.orgs).values(rows.slice(k, k + 400)).onConflictDoNothing();
  if (rows.length) {
    const added = await db.select({ id: t.orgs.id, name: t.orgs.name, slug: t.orgs.slug, type: t.orgs.type }).from(t.orgs).where(inArray(t.orgs.slug, rows.map((r) => r.slug)));
    const bySlug = new Map(added.map((a) => [a.slug, a]));
    for (const n of missing) {
      const a = bySlug.get(slugify(n.name));
      if (a) byKey.set(key(n.name), { id: a.id, type: a.type });
    }
  }
  const out = new Map<string, { id: number; type: string }>();
  for (const n of names) {
    const hit = byKey.get(key(n.name));
    if (hit) out.set(n.name, hit);
  }
  return out;
}

export async function syncList(db: Db, fetcher: Fetcher, today: string): Promise<string> {
  const now = Number(today.slice(0, 4));
  const board = currentCycle(new Date(`${today}T12:00:00Z`));
  const summers = [...new Set([board - 1, board].filter((s) => s >= now))];
  const listings: (Listing & { summer: number })[] = [];
  const seenIds = new Set<string>();
  // The list for next summer usually also carries a few postings for the summer after.
  for (const s of [...new Set([Number(today.slice(5, 7)) <= 5 ? now : now + 1, ...summers])]) {
    const res = await fetcher(listUrl(s)).catch(() => null);
    if (!res?.ok) continue;
    for (const l of parseListings(await res.json(), summers)) if (!seenIds.has(l.id!)) (seenIds.add(l.id!), listings.push(l));
  }
  if (!listings.length) throw new Error("community list: nothing for these summers");
  const typeFor = (l: Listing) => {
    const guess = orgTypeFromName(l.company_name!);
    return guess !== "corp" && guess !== "other" ? guess : l.category === "Quant" || l.category === "Quantitative Finance" ? "hf" : "corp"; // a software intern can work anywhere: an airline, a bank
  };
  const orgs = await orgIdsFor(db, listings.map((l) => ({ name: l.company_name!, type: typeFor(l) })));
  const items: Incoming[] = [];
  for (const l of listings) {
    const org = orgs.get(l.company_name!);
    if (!org) continue;
    items.push({
      externalId: `list:${l.id}`,
      orgId: org.id,
      title: l.title!,
      url: l.url && /^https:\/\//.test(l.url) ? l.url : null,
      open: l.active === true,
      opensOn: l.date_posted ? new Date(l.date_posted * 1000).toISOString().slice(0, 10) : today,
      deadline: null,
      cycle: l.summer,
      track: listTrack(l.title!, l.category),
    });
  }
  const r = await savePostings(db, "list:", items);
  return `community list: ${items.filter((i) => i.open).length} open, +${r.added} new, ${r.closed} closed`;
}

/** One scheduled run: "list" (community list), "boards" (employers' feeds) or "discover" (find more boards). */
export async function runWatcher(db: Db, fetcher: Fetcher, step: string, today = new Date().toISOString().slice(0, 10)): Promise<unknown> {
  if (step === "list") return { list: await syncList(db, fetcher, today) };
  if (step === "boards") return { boards: await syncBoards(db, fetcher, 7000, today) };
  if (step === "discover") return { discovered: await discoverBoards(db, fetcher, 12, 7000) };
  throw new Error("unknown step");
}

/** Seeds the known boards from db/seed/job_sources.json, matching employers by name. Idempotent. */
export async function seedJobSources(db: Db, rows: [string, string, string][]): Promise<number> {
  const orgs = await db.select({ id: t.orgs.id, name: t.orgs.name }).from(t.orgs).where(inArray(t.orgs.name, rows.map((r) => r[0])));
  const byName = new Map(orgs.map((o) => [o.name, o.id]));
  const values = rows.filter((r) => byName.has(r[0]) && (JOB_KINDS as readonly string[]).includes(r[1])).map((r) => ({ orgId: byName.get(r[0])!, kind: r[1], token: r[2], found: "seed" }));
  if (!values.length) return 0;
  const added = await db.insert(t.jobSources).values(values).onConflictDoNothing().returning({ id: t.jobSources.id });
  return added.length;
}

// ---------- Admin ----------

export async function listSources(db: Db) {
  const sources = await db
    .select({ id: t.jobSources.id, kind: t.jobSources.kind, token: t.jobSources.token, enabled: t.jobSources.enabled, found: t.jobSources.found, lastCheckedAt: t.jobSources.lastCheckedAt, lastStatus: t.jobSources.lastStatus, org: t.orgs.name })
    .from(t.jobSources)
    .innerJoin(t.orgs, eq(t.orgs.id, t.jobSources.orgId))
    .orderBy(sql`${t.jobSources.enabled} desc`, t.orgs.name);
  const [found] = await db
    .select({ open: sql<number>`count(*) filter (where ${t.postings.status} = 'open')::int`, all: sql<number>`count(*)::int` })
    .from(t.postings)
    .where(sql`${t.postings.externalId} is not null`);
  return { sources, open: Number(found?.open ?? 0), all: Number(found?.all ?? 0) };
}

/** Accepts a board name or a pasted link ("https://boards.greenhouse.io/janestreet" → janestreet). */
export function boardToken(input: string): string | null {
  const m = input.trim().match(/(?:greenhouse\.io\/(?:embed\/job_app\?for=)?|lever\.co\/(?:v0\/postings\/)?|ashbyhq\.com\/(?:posting-api\/job-board\/)?|smartrecruiters\.com\/(?:v1\/companies\/)?|workable\.com\/(?:api\/v1\/widget\/accounts\/)?)([A-Za-z0-9_.-]+)/);
  const token = m ? m[1] : input.trim();
  return /^[A-Za-z0-9_.-]{2,80}$/.test(token) ? token : null;
}

export async function addSource(db: Db, orgId: number, kind: string, token: string): Promise<void> {
  await db.insert(t.jobSources).values({ orgId, kind, token, found: "admin" }).onConflictDoNothing();
}

export async function setSourceEnabled(db: Db, id: number, enabled: boolean): Promise<void> {
  await db.update(t.jobSources).set({ enabled, lastCheckedAt: null }).where(eq(t.jobSources.id, id));
}
