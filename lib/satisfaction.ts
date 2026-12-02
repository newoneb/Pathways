// Career Regret and Satisfaction Index (brief §5): periodic private check-ins, published only as totals
// for groups with at least K_MIN verified people (and employers with 15+, §14.5).
import { and, desc, eq } from "drizzle-orm";
import * as t from "../db/schema";
import { type Cohort, type FactCheckin, type FactPosition, type Person, distOf, employerKey, familyLabel, orgTypeLabel } from "./cohort";
import type { Db } from "./db";
import { K_MIN, bandCount, sharePct, type CountBand } from "./privacy";
import { CHOOSE_AGAIN, LEAVE_INTENTS } from "./taxonomy";

export type CheckinInput = { positionId: number | null; chooseAgain: string; expectations: number | null; compSatisfaction: number | null; workLife: number | null; growth: number | null; leaveIntent: string | null; altTrackId: number | null };

export async function saveCheckin(db: Db, profileId: number, v: CheckinInput, now = new Date()) {
  if (!(CHOOSE_AGAIN as readonly string[]).includes(v.chooseAgain)) throw new Error("Answer whether you'd choose it again.");
  const score = (x: number | null, lo: number, hi: number) => (x === null || (Number.isInteger(x) && x >= lo && x <= hi) ? x : null);
  const month = now.toISOString().slice(0, 7);
  let positionId = v.positionId;
  if (positionId) {
    const [p] = await db.select({ id: t.positions.id }).from(t.positions).where(and(eq(t.positions.id, positionId), eq(t.positions.profileId, profileId)));
    if (!p) positionId = null;
  }
  const values = {
    profileId, positionId, recordedMonth: month, chooseAgain: v.chooseAgain, expectations: score(v.expectations, -2, 2), compSatisfaction: score(v.compSatisfaction, 1, 5), workLife: score(v.workLife, 1, 5), growth: score(v.growth, 1, 5),
    leaveIntent: v.leaveIntent && (LEAVE_INTENTS as readonly string[]).includes(v.leaveIntent) ? v.leaveIntent : null, altTrackId: v.chooseAgain === "yes" ? null : v.altTrackId,
  };
  // One check-in per month: a second one the same month replaces the first.
  const [existing] = await db.select({ id: t.checkins.id }).from(t.checkins).where(and(eq(t.checkins.profileId, profileId), eq(t.checkins.recordedMonth, month)));
  if (existing) await db.update(t.checkins).set(values).where(eq(t.checkins.id, existing.id));
  else await db.insert(t.checkins).values(values);
}

export async function lastCheckin(db: Db, profileId: number) {
  const [c] = await db.select().from(t.checkins).where(eq(t.checkins.profileId, profileId)).orderBy(desc(t.checkins.recordedMonth)).limit(1);
  return c ?? null;
}

// ---------- Public index ----------
export type Dimension = "industry" | "role" | "employer" | "school";
export type IndexRow = { key: string; label: string; href: string | null; band: CountBand; again: number; better: number; worse: number; workLife: number | null; pay: number | null; leaving: number };

const latest = (p: Person): { c: FactCheckin; pos: FactPosition | undefined } | null => {
  const c = p.facts.checkins[p.facts.checkins.length - 1];
  if (!c) return null;
  return { c, pos: c.position !== null ? p.facts.positions[c.position] : p.facts.positions[p.facts.positions.length - 1] };
};
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  return Math.round(m * 2) / 2;
};

export function satisfactionIndex(cohort: Cohort, dim: Dimension): IndexRow[] {
  const groups = new Map<string, { label: string; href: string | null; people: Person[] }>();
  for (const p of cohort.people) {
    if (!p.verified) continue; // the index uses verified records only
    const l = latest(p);
    if (!l) continue;
    let key: string | null = null, label = "", href: string | null = null;
    if (dim === "school") {
      if (p.schoolId === null) continue;
      const s = cohort.schools.get(p.schoolId);
      key = `s${p.schoolId}`; label = s?.name ?? "School"; href = s ? `/schools/${s.slug}` : null;
    } else if (l.pos) {
      if (dim === "industry") { key = l.pos.orgType; label = orgTypeLabel(l.pos.orgType); }
      if (dim === "role") { key = l.pos.family; label = familyLabel(l.pos.family); }
      if (dim === "employer") {
        label = employerKey(cohort, l.pos.orgId, l.pos.orgType);
        key = label;
        const org = cohort.orgs.get(l.pos.orgId);
        href = org && label === org.name ? `/exits/${org.slug}` : null;
      }
    }
    if (!key) continue;
    const g = groups.get(key) ?? { label, href, people: [] };
    g.people.push(p);
    groups.set(key, g);
  }
  const rows: IndexRow[] = [];
  for (const [key, g] of groups) {
    if (g.people.length < K_MIN) continue;
    const cs = g.people.map((p) => latest(p)!.c);
    const share = (f: (c: FactCheckin) => boolean) => sharePct(cs.filter(f).length / cs.length);
    rows.push({
      key, label: g.label, href: g.href, band: bandCount(g.people.length),
      again: share((c) => c.again === "yes"),
      better: share((c) => (c.expectations ?? 0) > 0),
      worse: share((c) => (c.expectations ?? 0) < 0),
      workLife: cs.filter((c) => c.workLife !== null).length >= K_MIN ? median(cs.map((c) => c.workLife).filter((x): x is number => x !== null)) : null,
      pay: cs.filter((c) => c.comp !== null).length >= K_MIN ? median(cs.map((c) => c.comp).filter((x): x is number => x !== null)) : null,
      leaving: share((c) => c.leave === "within_year" || c.leave === "leaving"),
    });
  }
  return rows.sort((a, b) => b.again - a.again || a.label.localeCompare(b.label));
}

/** If they could choose again, what they'd pick instead (among people who said "no" or "not sure"). */
export function regretTargets(cohort: Cohort) {
  return distOf(cohort.people.filter((p) => latest(p) && latest(p)!.c.again !== "yes"), (p) => [latest(p)!.c.altTrackId ? cohort.tracks.get(latest(p)!.c.altTrackId!)?.name : null]);
}
export function overall(cohort: Cohort) {
  return distOf(cohort.people.filter((p) => latest(p)), (p) => [{ yes: "Would choose the same path again", unsure: "Not sure", no: "Would choose differently" }[latest(p)!.c.again]]);
}
