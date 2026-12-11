// 90-day milestones (D-065): the numbers an investor asked to see, computed live for the admin page.
// Admin-only. Counts are exact here because nothing on this page is public.
import { and, count, countDistinct, eq, gte, isNotNull, lt, ne, sql } from "drizzle-orm";
import * as t from "../db/schema";
import type { Db } from "./db";
import { feedbackSummary } from "./feedback";
import { rowsOf } from "./db";
import { K_MIN } from "./privacy";
import { PLAYS } from "./via";

export type Milestone = { key: string; label: string; value: number; target: number; unit: "count" | "pct"; detail: string };
/** Verified contributors by the tagged link that first brought them (D-072). `tag` is null for no tag. */
export type Source = { tag: string | null; label: string; total: number; thisWeek: number };

/** Monday 00:00 UTC of the week containing `d`. */
export function weekStart(d: Date): Date {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = (x.getUTCDay() + 6) % 7; // Monday = 0
  x.setUTCDate(x.getUTCDate() - dow);
  return x;
}

/** Users who touched their recruiting tracker (added or moved an application, or set an alert) in [from, to). */
async function activeUsers(db: Db, from: Date, to: Date): Promise<Set<string>> {
  const f = from.toISOString(), e = to.toISOString();
  const res = await db.execute(sql`
    select distinct user_id::text as id from applications where (created_at >= ${f} and created_at < ${e}) or (updated_at >= ${f} and updated_at < ${e})
    union select distinct a.user_id::text from application_events ev join applications a on a.id = ev.application_id where ev.created_at >= ${f} and ev.created_at < ${e}
    union select distinct user_id::text from alerts where created_at >= ${f} and created_at < ${e}`);
  const fake = new Set(rowsOf<{ id: string }>(await db.execute(sql`select distinct user_id::text as id from profiles where is_synthetic`)).map((r) => r.id));
  return new Set(rowsOf<{ id: string }>(res).map((r) => r.id).filter((id) => !fake.has(id)));
}

export async function milestones(db: Db, now = new Date()) {
  // Made-up people (the demo cohort, dev fixtures) never count here, whatever demo mode shows (D-074).
  const real = eq(t.profiles.isSynthetic, false);
  const realUser = sql`not exists (select 1 from profiles p where p.user_id = ${t.applications.userId} and p.is_synthetic)`;
  const verifiedSelf = and(eq(t.profiles.source, "self"), isNotNull(t.profiles.verifiedAt), real);
  const [{ n: contributors }] = await db.select({ n: count() }).from(t.profiles).where(verifiedSelf);
  const [{ n: allPaths }] = await db.select({ n: count() }).from(t.profiles).where(real);
  const [{ n: founderPaths }] = await db.select({ n: count() }).from(t.profiles).where(and(ne(t.profiles.source, "self"), real));
  const [{ n: applications }] = await db.select({ n: count() }).from(t.applications).where(realUser);
  const [{ n: attempts }] = await db.select({ n: count() }).from(t.attempts).innerJoin(t.profiles, eq(t.profiles.id, t.attempts.profileId)).where(real);
  const [{ n: unsuccessful }] = await db.select({ n: countDistinct(t.attempts.profileId) }).from(t.attempts).innerJoin(t.profiles, eq(t.profiles.id, t.attempts.profileId)).where(and(eq(t.attempts.outcome, "no_offer"), real));

  // Retention: of people active on their tracker last week, the share active again this week (to date)
  // and, for a full-week comparison, the two complete weeks before.
  const thisWeek = weekStart(now);
  const lastWeek = new Date(thisWeek.getTime() - 7 * 864e5);
  const twoAgo = new Date(thisWeek.getTime() - 14 * 864e5);
  const [aThis, aLast, aTwo] = await Promise.all([activeUsers(db, thisWeek, now), activeUsers(db, lastWeek, thisWeek), activeUsers(db, twoAgo, lastWeek)]);
  const kept = (prev: Set<string>, next: Set<string>) => (prev.size ? Math.round((100 * [...prev].filter((u) => next.has(u)).length) / prev.size) : 0);
  const retentionFull = kept(aTwo, aLast);
  const retentionToDate = kept(aLast, aThis);

  // Organic or referred: of verified paths, the share people added themselves rather than entered by the team.
  const base = Number(contributors) + Number(founderPaths);
  const organicPct = base ? Math.round((100 * Number(contributors)) / base) : 0;
  const [{ n: referred }] = await db.select({ n: count() }).from(t.profiles).where(and(verifiedSelf, isNotNull(t.profiles.referral)));

  // Communities: schools with five or more verified contributors, plus clubs with five or more members.
  const schools = rowsOf<{ name: string; n: number }>(
    await db.execute(sql`select s.name, count(*)::int as n from profiles p join schools s on s.id = p.school_id
      where p.verified_at is not null and p.source = 'self' and not p.is_synthetic group by s.name having count(*) >= ${K_MIN} order by n desc`),
  );
  const clubs = rowsOf<{ name: string; n: number }>(
    await db.execute(sql`select c.name, count(*)::int as n from club_members m join clubs c on c.id = m.club_id group by c.name having count(*) >= ${K_MIN} order by n desc`),
  );

  const fb = await feedbackSummary(db, 30);

  // Where contributors came from (D-072): verified self-added paths by their first tagged link.
  const sources: Source[] = rowsOf<{ tag: string | null; total: number; week: number }>(
    await db.execute(sql`select via as tag, count(*)::int as total, (count(*) filter (where created_at >= ${thisWeek.toISOString()}))::int as week
      from profiles where source = 'self' and verified_at is not null and not is_synthetic group by via order by count(*) desc, via`),
  ).map((r) => ({ tag: r.tag, label: r.tag ? (PLAYS[r.tag] ?? r.tag) : "No tag (typed the address, or an untagged link)", total: Number(r.total), thisWeek: Number(r.week) }));
  const [{ n: newThisWeek }] = await db.select({ n: count() }).from(t.profiles).where(and(verifiedSelf, gte(t.profiles.createdAt, thisWeek), lt(t.profiles.createdAt, now)));

  const list: Milestone[] = [
    { key: "contributors", label: "Verified contributors", value: Number(contributors), target: 500, unit: "count", detail: `People who added their own path and confirmed their email. ${Number(newThisWeek)} new this week. Not counted: ${Number(founderPaths)} paths you entered or imported (${Number(allPaths)} paths in all).` },
    { key: "applications", label: "Recorded applications", value: Number(applications), target: 5000, unit: "count", detail: `Applications in people's trackers. Past recruiting attempts in submitted paths: ${Number(attempts)}.` },
    { key: "unsuccessful", label: "Unsuccessful recruiting histories", value: Number(unsuccessful), target: 150, unit: "count", detail: "People whose path includes a goal they recruited for and didn't get an offer." },
    { key: "retention", label: "Weekly retention during recruiting", value: retentionFull, target: 30, unit: "pct", detail: `Of the ${aTwo.size} people who used their tracker two weeks ago, the share who used it again last week. Last week to this week so far: ${retentionToDate}% of ${aLast.size}.` },
    { key: "organic", label: "Organic or referred sign-ups", value: organicPct, target: 40, unit: "pct", detail: `Of all paths (verified contributors plus the ${Number(founderPaths)} you entered or imported), the share people added themselves. ${Number(referred)} came through a school, club or personal invite link.` },
    { key: "communities", label: "University communities", value: schools.length, target: 3, unit: "count", detail: schools.length ? `Schools with five or more verified contributors: ${schools.map((s) => `${s.name} (${s.n})`).join(", ")}.` : "No school has five verified contributors yet." },
  ];
  return { list, clubs, feedback: fb, sources };
}
