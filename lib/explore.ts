// "People like me" (D-076): filters by school tier, major, GPA band and goal, and the moves each page starts
// from, read from the anonymous cohort snapshot so any filter can be applied without new aggregates.
// Every figure still goes through lib/breakdown.ts (five verified people, 15 to name an employer).
import { drillInto, exploreMoves, type FieldBreakdown, type Move, moveOf } from "./breakdown";
import { aimedFor, type Cohort, firstJob, loadCohort, matches, type Person } from "./cohort";
import type { Db } from "./db";
import { K_MIN } from "./privacy";
import { CIP2, GPA_BANDS } from "./taxonomy";

/** aim: a track id, for people who tried for it or said they aimed for it (their Plan A). */
export type PeopleFilter = { tier: number | null; major: string | null; gpa: string | null; aim: number | null };
export const NO_FILTER: PeopleFilter = { tier: null, major: null, gpa: null, aim: null };
type Params = Record<string, string | string[] | undefined>;

export function parseFilter(sp: Params): PeopleFilter {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : null);
  const tier = Number(one("tier"));
  const major = one("major");
  const gpa = one("gpa");
  const aim = Number(one("aim"));
  return {
    tier: [1, 2, 3, 4].includes(tier) ? tier : null,
    major: major && major in CIP2 ? major : null,
    gpa: gpa && (GPA_BANDS as readonly string[]).includes(gpa) ? gpa : null,
    aim: Number.isInteger(aim) && aim > 0 ? aim : null,
  };
}
export const isFiltered = (f: PeopleFilter) => Boolean(f.tier || f.major || f.gpa || f.aim);
export const filterPeople = (people: Person[], f: PeopleFilter) =>
  isFiltered(f) ? people.filter((p) => matches(p, { schoolTier: f.tier, majorCip2: f.major, gpaBand: f.gpa }) && (!f.aim || aimedFor(p, f.aim))) : people;

/** Goals worth offering as a filter: those five or more verified people in the unfiltered set aimed for. */
export function aimOptions(cohort: Pick<Cohort, "tracks">, people: Person[]): { value: string; label: string }[] {
  const n = new Map<number, number>();
  for (const p of people) {
    if (!p.verified) continue;
    const ids = new Set([...p.facts.attempts.map((a) => a.trackId), ...p.facts.intents.map((i) => i.trackId), ...p.facts.apps.map((a) => a.trackId).filter((x): x is number => x !== null)]);
    for (const id of ids) n.set(id, (n.get(id) ?? 0) + 1);
  }
  return [...n]
    .filter(([id, v]) => v >= K_MIN && cohort.tracks.has(id))
    .map(([id]) => ({ value: String(id), label: cohort.tracks.get(id)!.name }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** Majors worth offering as a filter: those with five or more verified people in the unfiltered set. */
export function majorOptions(people: Person[]): { value: string; label: string }[] {
  const n = new Map<string, number>();
  for (const p of people) if (p.verified && p.majorCip2) n.set(p.majorCip2, (n.get(p.majorCip2) ?? 0) + 1);
  return [...n]
    .filter(([, v]) => v >= K_MIN)
    .map(([value]) => ({ value, label: CIP2[value] ?? value }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

// ---------- Where each page's moves start ----------
const after = (p: Person, at: (x: Person["facts"]["positions"][number]) => boolean) => {
  const i = p.facts.positions.findIndex(at);
  return i >= 0 ? moveOf(p, i + 1) : null;
};
const keep = (ms: (Move | null)[]) => ms.filter((m): m is Move => m !== null);

/** The next job after someone's first job at a firm (or one of its groups): a promotion there counts. */
export const movesAfterOrg = (people: Person[], orgId: number, groupId: number | null = null) =>
  keep(people.map((p) => after(p, (x) => x.orgId === orgId && (groupId === null || x.groupId === groupId))));
export const movesAfterType = (people: Person[], orgType: string) => keep(people.map((p) => after(p, (x) => x.orgType === orgType)));

/**
 * Where someone went after their first attempt at a goal ended with no offer. The first, not the latest:
 * someone who missed, took another job and got in two years later belongs here, and is exactly who the
 * "led back to the goal" figure counts.
 */
export function movesAfterNoOffer(people: Person[], trackId: number): Move[] {
  return keep(
    people.map((p) => {
      const a = [...p.facts.attempts].filter((x) => x.trackId === trackId && x.outcome === "no_offer").sort((x, y) => x.cycle - y.cycle)[0];
      if (!a) return null;
      const j = firstJob(p);
      return moveOf(p, a.next ?? (j ? p.facts.positions.indexOf(j) : null));
    }),
  );
}
export const firstJobMoves = (people: Person[]) =>
  keep(people.map((p) => {
    const j = firstJob(p);
    return j ? moveOf(p, p.facts.positions.indexOf(j)) : null;
  }));

type Option = { value: string; label: string };
export type Explore = { fields: FieldBreakdown; drill: ReturnType<typeof drillInto>; majors: Option[]; aims: Option[]; filter: PeopleFilter };

function explore(cohort: Cohort, start: (people: Person[]) => Move[], filter: PeopleFilter, field: string | null, opts: { stayedOrgId?: number; goalFamily?: string | null } = {}): Explore {
  const moves = start(filterPeople(cohort.people, filter));
  const fields = exploreMoves(cohort, moves, opts);
  const everyone = start(cohort.people).map((m) => m.p);
  return { fields, drill: drillInto(cohort, moves, fields, field, opts), majors: majorOptions(everyone), aims: aimOptions(cohort, everyone), filter };
}

export const fieldParam = (sp: Params) => (typeof sp.field === "string" && /^(field|type|sector):[a-z_]+$|^other$/.test(sp.field) ? sp.field : null);

export async function exploreAfterOrg(db: Db, orgId: number, groupId: number | null, sp: Params): Promise<Explore> {
  return explore(await loadCohort(db), (ps) => movesAfterOrg(ps, orgId, groupId), parseFilter(sp), fieldParam(sp), { stayedOrgId: orgId });
}
export async function exploreAfterType(db: Db, orgType: string, sp: Params): Promise<Explore> {
  return explore(await loadCohort(db), (ps) => movesAfterType(ps, orgType), parseFilter(sp), fieldParam(sp));
}
/** Plan B: each field also says how many later reached the goal's role family, and after how long. */
export async function explorePlanB(db: Db, trackId: number, sp: Params): Promise<Explore & { goalFamily: string | null }> {
  const cohort = await loadCohort(db);
  const goalFamily = cohort.tracks.get(trackId)?.targetFamily ?? null;
  return { ...explore(cohort, (ps) => movesAfterNoOffer(ps, trackId), parseFilter(sp), fieldParam(sp), { goalFamily }), goalFamily };
}

/** A link to this page with the same filters, optionally opening one field. */
export function exploreHref(path: string, f: PeopleFilter, field?: string | null): string {
  const q = new URLSearchParams();
  if (f.tier) q.set("tier", String(f.tier));
  if (f.major) q.set("major", f.major);
  if (f.gpa) q.set("gpa", f.gpa);
  if (f.aim) q.set("aim", String(f.aim));
  if (field) q.set("field", field);
  const s = q.toString();
  return `${path}${s ? `?${s}` : ""}${field ? "#field" : ""}`;
}
