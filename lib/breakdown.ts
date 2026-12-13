// Where people went, as fields with the employers and roles inside them (D-076). One shape for every
// "where they went" list: after a firm (/exits), after missing a goal (/plan-b) and a school's first jobs.
// Built in memory from the anonymous cohort snapshot, so every list can be filtered (school tier, major,
// GPA) and opened up (what happened after a field), and each field row says how it went: years there,
// satisfaction, pay, hours, where people went next and, on Plan B pages, how many got back to the goal.
//
//   Private equity and growth equity · 30% · 20–49 people
//     Employers: KKR (5–9), Blackstone (5–9), other private equity firms (10–19)
//     Roles: Private equity associate (10–19), growth equity associate (5–9)
//
// Privacy (spec §14, lib/privacy.ts): nothing below five verified people; an employer is named only with 15+
// verified people anywhere (§14.5) and never when it's a placeholder ("Bank (unlisted)", "MBA Program").
// A field too small to list joins "Other <sector>" when that reaches five; "other employers", "other roles"
// and "everything else" are shown only at five or more. Nothing under five is ever labeled, so subtracting
// shown rows from a total says only that a few people went somewhere unnamed. Employers and roles inside a
// field carry people bands and no shares, so they can't be subtracted exactly from the field's figure.
import { type FactPosition, medianBandOf, medianOf, type Person, rateOf } from "./cohort";
import { roleNodeLabel } from "./nodes";
import { type CountBand, K_MIN, SMALL_ORG_MIN, SUPPRESSED_MESSAGE, bandCount, cellWeight, sharePct } from "./privacy";
import { fieldInfo, moveField, type Sector, sectorName, sectorOtherLabel } from "./rollup";
import { COMP_BANDS, HOURS_BANDS, ORG_TYPE_PLURALS, type OrgType } from "./taxonomy";

/** One aggregate cell. dim "org": key is an org id, or "rest|<orgType>" for employers that can't be named; dim "role": the role family. */
export type MoveCell = { field: string; dim: "org" | "role"; key: string; n: number; nVerified: number };
export type NamedOrg = { id: number; name: string; slug: string; type: string };

export type BreakdownEmployer = { key: string; name: string; slug: string; band: CountBand; stayed: boolean };
export type BreakdownRole = { key: string; label: string; band: CountBand };
export type BreakdownRow = {
  key: string; // "field:pe", "type:bank" or "sector:finance"
  label: string;
  sector: Sector | null;
  band: CountBand;
  pct: number;
  employers: BreakdownEmployer[];
  otherEmployers: { label: string; band: CountBand } | null;
  roles: BreakdownRole[];
  otherRoles: { band: CountBand } | null;
  fields: string[]; // the field keys counted in this row (one, or several for "Other <sector>")
  detail?: RowDetail;
};
/** How a field went for the people in it (D-076). Each figure needs five verified people behind it. */
export type RowDetail = {
  years: number | null; // median years in that job, of those who have moved on
  satisfaction: number | null; // median 1–5
  pay: string | null; // median pay band
  hours: string | null; // median weekly hours band
  next: { key: string; label: string; band: CountBand }[]; // fields of the move after, five or more each
  goal: { pct: number; lo: number; hi: number; years: number | null } | null; // later reached the goal (Plan B)
};
export type FieldBreakdown =
  | { status: "suppressed"; message: string }
  | {
      status: "ok";
      total: CountBand;
      rows: BreakdownRow[];
      /** The shown rows summed by sector, heaviest first, for long lists (made only from rows already shown). */
      sectors: { id: Sector | null; label: string; band: CountBand; pct: number; rows: string[] }[];
      other: { band: CountBand; pct: number } | null;
    };

/** Employers that stand for "somewhere I'd rather not name" or a kind of program, never a firm to list. */
const PLACEHOLDER_SLUGS = new Set(["mba-program", "law-school", "medical-school", "masters-program", "phd-program", "pending-review"]);
export const isPlaceholderOrg = (slug: string | undefined | null) => !slug || slug.endsWith("-unlisted") || PLACEHOLDER_SLUGS.has(slug);

/** The org cell key for a move: the org's id when it can be named, otherwise its kind. */
export function employerKey(org: { id: number; type: string; slug?: string | null }, verifiedPeopleAtOrg: number): string {
  return verifiedPeopleAtOrg >= SMALL_ORG_MIN && !isPlaceholderOrg(org.slug) ? String(org.id) : `rest|${org.type}`;
}

type Tally = { v: number; w: number };
const tally = (cells: MoveCell[]) => cells.reduce<Tally>((s, c) => ({ v: s.v + c.nVerified, w: s.w + cellWeight(c.n, c.nVerified) }), { v: 0, w: 0 });
const byKey = (cells: MoveCell[]) => {
  const m = new Map<string, Tally>();
  for (const c of cells) {
    const t = m.get(c.key) ?? { v: 0, w: 0 };
    t.v += c.nVerified;
    t.w += cellWeight(c.n, c.nVerified);
    m.set(c.key, t);
  }
  return m;
};
const heavierFirst = <T extends { w: number; v: number; key: string }>(a: T, b: T) => b.w - a.w || b.v - a.v || (a.key < b.key ? -1 : 1);

/** Items with five or more, heaviest first, and how many verified people are left over. */
export function pickShown<T extends { key: string; v: number; w: number }>(items: T[], totalV: number): { shown: T[]; restV: number } {
  const shown = items.filter((i) => i.v >= K_MIN).sort(heavierFirst);
  return { shown, restV: totalV - shown.reduce((s, i) => s + i.v, 0) };
}

export function fieldBreakdown(cells: MoveCell[], orgs: Map<number, NamedOrg>, opts: { stayedOrgId?: number } = {}): FieldBreakdown {
  const clean = cells.filter((c) => c.n > 0 && Number.isFinite(c.nVerified));
  const orgCells = clean.filter((c) => c.dim === "org");
  const roleCells = clean.filter((c) => c.dim === "role");
  const total = tally(orgCells);
  if (total.v < K_MIN) return { status: "suppressed", message: SUPPRESSED_MESSAGE };

  const fields = new Map<string, Tally & { key: string; sector: Sector | null }>();
  for (const c of orgCells) {
    const f = fields.get(c.field) ?? { key: c.field, v: 0, w: 0, sector: fieldInfo(c.field).sector };
    f.v += c.nVerified;
    f.w += cellWeight(c.n, c.nVerified);
    fields.set(c.field, f);
  }

  // Rows: fields with five or more, then "Other <sector>" for the rest of a sector when that reaches five.
  type Group = { key: string; label: string; sector: Sector | null; fields: string[]; v: number; w: number };
  const rows: Group[] = [...fields.values()].filter((f) => f.v >= K_MIN).map((f) => ({ key: f.key, label: fieldInfo(f.key).label, sector: f.sector, fields: [f.key], v: f.v, w: f.w }));
  const inRow = new Set(rows.flatMap((r) => r.fields));
  const bySector = new Map<Sector, Group>();
  for (const f of fields.values()) {
    if (inRow.has(f.key) || !f.sector) continue;
    const g = bySector.get(f.sector) ?? { key: `sector:${f.sector}`, label: sectorOtherLabel(f.sector), sector: f.sector, fields: [], v: 0, w: 0 };
    g.fields.push(f.key);
    g.v += f.v;
    g.w += f.w;
    bySector.set(f.sector, g);
  }
  for (const g of bySector.values()) if (g.v >= K_MIN) rows.push(g);
  rows.sort(heavierFirst);
  const rest = () => total.v - rows.reduce((s, r) => s + r.v, 0);

  const out: BreakdownRow[] = rows.map((r) => {
    const inField = (c: MoveCell) => r.fields.includes(c.field);
    // Employers: named ones with five or more; the remainder is everything else in the row.
    const emp = [...byKey(orgCells.filter(inField))].map(([key, t]) => ({ key, ...t }));
    const named = emp.filter((e) => !e.key.startsWith("rest|") && orgs.has(Number(e.key)));
    const { shown: shownEmp, restV: empRest } = pickShown(named, r.v);
    const restTypes = new Set(
      emp.filter((e) => !shownEmp.includes(e)).map((e) => (e.key.startsWith("rest|") ? e.key.slice(5) : (orgs.get(Number(e.key))?.type ?? "other"))),
    );
    const restType = restTypes.size === 1 ? [...restTypes][0] : null;
    const otherLabel = restType && restType !== "other" ? `Other ${(ORG_TYPE_PLURALS[restType as OrgType] ?? "employers").toLowerCase()}` : "Other employers";
    // Roles: the same rule within the row.
    const roles = [...byKey(roleCells.filter(inField).map((c) => ({ ...c, key: c.key.split("|")[0] })))].map(([key, t]) => ({ key, ...t })); // one row per title, whatever the employer
    const { shown: shownRoles, restV: roleRest } = pickShown(roles, r.v);
    return {
      key: r.key,
      label: r.label,
      sector: r.sector,
      band: bandCount(r.v),
      pct: sharePct(r.w / total.w),
      employers: shownEmp.map((e) => {
        const o = orgs.get(Number(e.key))!;
        return { key: e.key, name: o.name, slug: o.slug, band: bandCount(e.v), stayed: o.id === opts.stayedOrgId };
      }),
      otherEmployers: shownEmp.length && empRest >= K_MIN ? { label: otherLabel, band: bandCount(empRest) } : null,
      roles: shownRoles.map((x) => ({ key: x.key, label: roleNodeLabel(`${x.key}|*|*|*`), band: bandCount(x.v) })),
      otherRoles: shownRoles.length && roleRest >= K_MIN ? { band: bandCount(roleRest) } : null,
      fields: r.fields,
    };
  });
  const restV = rest();
  const restW = total.w - rows.reduce((s, r) => s + r.w, 0);
  const sectorAcc = new Map<Sector | null, { v: number; w: number; rows: string[] }>();
  for (const r of rows) {
    const a = sectorAcc.get(r.sector) ?? { v: 0, w: 0, rows: [] };
    a.v += r.v;
    a.w += r.w;
    a.rows.push(r.key);
    sectorAcc.set(r.sector, a);
  }
  const sectors = [...sectorAcc]
    .map(([id, a]) => ({ id, label: id ? sectorName(id) : "Other roles", band: bandCount(a.v), pct: sharePct(a.w / total.w), rows: a.rows, w: a.w }))
    .sort((a, b) => b.w - a.w)
    .map(({ w: _w, ...x }) => x);
  return { status: "ok", total: bandCount(total.v), rows: out, sectors, other: restV >= K_MIN ? { band: bandCount(restV), pct: sharePct(restW / total.w) } : null };
}

// ---------- Moves: one per person, read from the cohort snapshot ----------
type CohortLike = { orgs: Map<number, { name: string; slug: string; type: string }>; orgPeople: Map<number, number> };
/** A person and the index of the position they moved into. */
export type Move = { p: Person; i: number; verified: boolean };
export const moveOf = (p: Person, i: number | null | undefined): Move | null => (i !== null && i !== undefined && i >= 0 && i < p.facts.positions.length ? { p, i, verified: p.verified } : null);
const posOf = (m: Move): FactPosition => m.p.facts.positions[m.i];
export const fieldOfMove = (m: Move) => moveField(posOf(m).family, posOf(m).orgType).key;

/** The same moves one step later: where each person went after the job they moved into. */
export const followOn = (moves: Move[]): Move[] => moves.map((m) => moveOf(m.p, m.i + 1)).filter((m): m is Move => m !== null);

export function cellsOfMoves(cohort: CohortLike, moves: Move[]): MoveCell[] {
  const acc = new Map<string, MoveCell>();
  const bump = (field: string, dim: "org" | "role", key: string, verified: boolean) => {
    const id = `${field}\u0000${dim}\u0000${key}`;
    const c = acc.get(id) ?? { field, dim, key, n: 0, nVerified: 0 };
    c.n++;
    if (verified) c.nVerified++;
    acc.set(id, c);
  };
  for (const m of moves) {
    const pos = posOf(m);
    const field = moveField(pos.family, pos.orgType).key;
    const org = cohort.orgs.get(pos.orgId);
    bump(field, "org", employerKey({ id: pos.orgId, type: pos.orgType, slug: org?.slug }, cohort.orgPeople.get(pos.orgId) ?? 0), m.verified);
    bump(field, "role", pos.family, m.verified);
  }
  return [...acc.values()];
}

/** Named employers for those cells, from the cohort's org list. */
export function cohortOrgs(cohort: CohortLike): Map<number, NamedOrg> {
  return new Map([...cohort.orgs].map(([id, o]) => [id, { id, name: o.name, slug: o.slug, type: o.type }]));
}

/** How the moves into one row went. goalFamily: the goal's role family; any role in its field counts as reaching it. */
export function detailOf(moves: Move[], goalFamily: string | null = null): RowDetail {
  const next = (m: Move) => m.p.facts.positions[m.i + 1];
  const ok = <T>(x: { status: string; value?: T; median?: T }) => (x.status === "ok" ? ((x.value ?? x.median) as T) : null);
  const years = medianOf(moves, (m) => {
    const pos = posOf(m);
    const n = next(m);
    return n ? n.start - pos.start : pos.end !== null ? pos.end - pos.start : null;
  });
  const after = new Map<string, number>();
  for (const m of moves) {
    if (!m.verified || !next(m)) continue;
    const f = moveField(next(m).family, next(m).orgType).key;
    after.set(f, (after.get(f) ?? 0) + 1);
  }
  let goal: RowDetail["goal"] = null;
  if (goalFamily) {
    // Any role in the goal's field counts (an IB associate reached investment banking, not only an analyst).
    const goalField = moveField(goalFamily, "").key;
    const hits = (x: FactPosition) => (goalField.startsWith("field:") ? moveField(x.family, x.orgType).key === goalField : x.family === goalFamily);
    const reached = (m: Move) => m.p.facts.positions.slice(m.i).find(hits) ?? null;
    const rate = rateOf(moves, (m) => reached(m) !== null);
    const yrs = medianOf(moves.filter((m) => reached(m)), (m) => reached(m)!.start - posOf(m).start);
    if (rate.status === "ok") goal = { pct: rate.pct, lo: rate.lo, hi: rate.hi, years: ok<number>(yrs) };
  }
  return {
    years: ok<number>(years),
    satisfaction: ok<number>(medianOf(moves, (m) => posOf(m).sat)),
    pay: ok<string>(medianBandOf(moves, (m) => posOf(m).comp, COMP_BANDS)),
    hours: ok<string>(medianBandOf(moves, (m) => posOf(m).hours, HOURS_BANDS)),
    next: [...after]
      .filter(([, v]) => v >= K_MIN)
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
      .slice(0, 3)
      .map(([key, v]) => ({ key, label: fieldInfo(key).label, band: bandCount(v) })),
    goal,
  };
}

/** The breakdown for a set of moves, with each row's detail. */
export function exploreMoves(cohort: CohortLike, moves: Move[], opts: { stayedOrgId?: number; goalFamily?: string | null } = {}): FieldBreakdown {
  const b = fieldBreakdown(cellsOfMoves(cohort, moves), cohortOrgs(cohort), opts);
  if (b.status !== "ok") return b;
  for (const row of b.rows) row.detail = detailOf(moves.filter((m) => row.fields.includes(fieldOfMove(m))), opts.goalFamily ?? null);
  return b;
}

/** One row opened up: its people's moves, and where they went after that. */
export function drillInto(cohort: CohortLike, moves: Move[], b: FieldBreakdown, key: string | null | undefined, opts: { goalFamily?: string | null } = {}) {
  if (!key || b.status !== "ok") return null;
  const row = b.rows.find((r) => r.key === key);
  if (!row) return null;
  const inRow = moves.filter((m) => row.fields.includes(fieldOfMove(m)));
  return { row, after: exploreMoves(cohort, followOn(inRow), { goalFamily: opts.goalFamily }) };
}
