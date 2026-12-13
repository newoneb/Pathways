// "Where they went" as fields, with the employers and roles inside each (D-076). Same league-table look as
// Distribution: rank, field, share bar, share, people; employers and roles sit under the field's name.
// Long lists (more than GROUP_OVER fields) are grouped under their sector ("Finance": investment banking,
// hedge funds…), so a school's spread reads as a handful of areas instead of a column of 5%s.
// Server component. Privacy is already applied by lib/breakdown.ts; this only lays it out.
import Link from "next/link";
import type { ReactNode } from "react";
import { BAND_TEXT, Ref, Suppressed } from "./Distribution";
import type { BreakdownRow, FieldBreakdown, RowDetail } from "@/lib/breakdown";
import { GPA_LABELS, TIER_LABELS } from "@/lib/taxonomy";

const GROUP_OVER = 8;
const range = (band: string) => band.replace("-", "–");
/** Shares are rounded to 5%, so a listed row under 2.5% reads "under 5%" rather than "0%". */
const share = (pct: number) => (pct > 0 ? `${pct}%` : "<5%");
const dash = (v: string) => v.replace(/(\d)-(\d)/g, "$1–$2");
const pay = (b: string) => (b.startsWith("<") ? `under $${b.slice(1)}` : `$${dash(b)}`);
const hours = (b: string) => (b.startsWith("<") ? `under ${b.slice(1)} hours a week` : `${dash(b)} hours a week`);
const years = (y: number) => `${y} ${y === 1 ? "year" : "years"}`;

/** "How it went" for one row: time there, satisfaction, pay, hours, where people went next, and the goal. */
function Detail({ d, goalLabel }: { d: RowDetail; goalLabel?: string }) {
  const facts = [
    d.years !== null ? `stayed a median of ${years(d.years)}` : null,
    d.satisfaction !== null ? `satisfaction ${d.satisfaction} of 5` : null,
    d.pay ? pay(d.pay) : null,
    d.hours ? hours(d.hours) : null,
  ].filter(Boolean);
  return (
    <>
      {facts.length ? (
        <p className="mt-1.5 text-sm text-ink-2">
          <span className="font-semibold text-ink">How it went: </span>
          {facts.join(" · ")}
        </p>
      ) : null}
      {d.next.length ? (
        <p className="mt-1 text-sm text-ink-2">
          <span className="font-semibold text-ink">Then: </span>
          {d.next.map((n, i) => (
            <span key={n.key}>
              {i > 0 ? " · " : ""}
              {n.label} <span className="tabular whitespace-nowrap">({range(n.band)})</span>
            </span>
          ))}
        </p>
      ) : null}
      {d.goal && goalLabel ? (
        <p className="mt-1 text-sm text-ink-2">
          <span className="font-semibold text-ink">Later got into {goalLabel}: </span>
          <span className="tabular">
            {d.goal.pct}%{d.goal.hi > d.goal.lo ? ` (likely ${d.goal.lo}–${d.goal.hi}%)` : ""}
          </span>
          {d.goal.years !== null ? `, a median of ${years(d.goal.years)} later` : ""}
        </p>
      ) : null}
    </>
  );
}

const Bar = ({ pct, i, thin = false }: { pct: number; i: number; thin?: boolean }) => (
  <div className={`bar${thin ? " opacity-70" : ""}`} aria-hidden>
    <span style={{ width: `${Math.max(2, pct)}%`, ["--i" as string]: i }} />
  </div>
);

function Items({ label, items }: { label: string; items: { key: string; node: ReactNode; band: string }[] }) {
  if (!items.length) return null;
  return (
    <p className="mt-1.5 text-sm leading-relaxed text-ink-2">
      <span className="font-semibold text-ink">{label}: </span>
      {items.map((i, n) => (
        <span key={i.key}>
          {n > 0 ? " · " : ""}
          {i.node} <span className="tabular whitespace-nowrap">({range(i.band)})</span>
        </span>
      ))}
    </p>
  );
}

export function FieldBreakdownTable({
  data,
  limit,
  lockedHref = "/submit",
  caption,
  head = "Field",
  fieldHref,
  goalLabel,
}: {
  data: FieldBreakdown;
  limit?: number; // free view: only the top N fields (spec F2)
  lockedHref?: string;
  caption?: string;
  head?: string;
  fieldHref?: (key: string) => string; // makes each field open up (D-076)
  goalLabel?: string; // Plan B: "investment banking", for "Later got into …"
}) {
  if (data.status !== "ok") return <Suppressed message={data.message} />;
  if (!data.rows.length) {
    return (
      <p className="note">
        These {BAND_TEXT[data.total]} went to many different fields, none with five people yet<Ref n={1} />.
      </p>
    );
  }
  const byKey = new Map(data.rows.map((r) => [r.key, r]));
  // Top-level units: each field, or for long lists each sector with its fields (a one-field sector stays a field).
  type Unit = { key: string; row?: BreakdownRow; sector?: { label: string; band: string; pct: number }; rows: BreakdownRow[] };
  const units: Unit[] =
    data.rows.length > GROUP_OVER
      ? data.sectors.map((sec) => {
          const rows = sec.rows.map((k) => byKey.get(k)!);
          return rows.length === 1 ? { key: rows[0].key, row: rows[0], rows: [] } : { key: `s:${sec.id ?? "other"}`, sector: sec, rows };
        })
      : data.rows.map((r) => ({ key: r.key, row: r, rows: [] }));
  const shown = limit ? units.slice(0, limit) : units;
  const hidden = units.length - shown.length + (limit && data.other ? 1 : 0);
  const cells = (r: BreakdownRow) => (
    <>
      <Items
        label="Employers"
        items={[
          ...r.employers.map((e) => ({
            key: e.key,
            band: e.band,
            node: (
              <Link href={`/exits/${e.slug}`} className="text-ink-2 underline decoration-rule hover:text-accent-ink">
                {e.stayed ? `Stayed at ${e.name}` : e.name}
              </Link>
            ),
          })),
          ...(r.otherEmployers ? [{ key: "__other", band: r.otherEmployers.band, node: <>{r.otherEmployers.label.toLowerCase()}</> }] : []),
        ]}
      />
      <Items
        label="Roles"
        items={[
          ...r.roles.map((x) => ({ key: x.key, band: x.band, node: <>{x.label}</> })),
          ...(r.otherRoles ? [{ key: "__other", band: r.otherRoles.band, node: <>other roles</> }] : []),
        ]}
      />
      {r.detail ? <Detail d={r.detail} goalLabel={goalLabel} /> : null}
    </>
  );
  const name = (key: string, label: string, cls: string) =>
    fieldHref ? (
      <Link href={fieldHref(key)} className={`${cls} text-ink underline decoration-rule underline-offset-2 hover:text-accent-ink`}>
        {label}
      </Link>
    ) : (
      <span className={cls}>{label}</span>
    );
  return (
    <div>
      <table className="league">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead>
          <tr>
            <th scope="col" className="rank">
              <span className="sr-only">Rank</span>
            </th>
            <th scope="col">{head}</th>
            <th scope="col" className="num">
              Share
            </th>
            <th scope="col" className="num hidden sm:table-cell">
              People
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.flatMap((u, i) => {
            const top = u.row ?? null;
            const topRow = (
              <tr key={u.key}>
                <td className="rank tabular text-sm">{i + 1}</td>
                <td>
                  {top ? name(top.key, top.label, "font-medium") : <span className="font-medium">{u.sector!.label}</span>}
                  <Bar pct={top ? top.pct : u.sector!.pct} i={i} />
                  {top ? cells(top) : null}
                  <span className="mt-1 block text-xs text-ink-2 sm:hidden">{BAND_TEXT[top ? top.band : u.sector!.band]}</span>
                </td>
                <td className="num font-semibold">{share(top ? top.pct : u.sector!.pct)}</td>
                <td className="num hidden text-sm text-ink-2 sm:table-cell">{BAND_TEXT[top ? top.band : u.sector!.band]}</td>
              </tr>
            );
            const children = u.rows.map((r) => (
              <tr key={r.key}>
                <td className="rank" />
                <td className="pl-4">
                  {name(r.key, r.label, "text-[0.95em]")}
                  <Bar pct={r.pct} i={i} thin />
                  {cells(r)}
                  <span className="mt-1 block text-xs text-ink-2 sm:hidden">{BAND_TEXT[r.band]}</span>
                </td>
                <td className="num text-sm">{share(r.pct)}</td>
                <td className="num hidden text-sm text-ink-2 sm:table-cell">{BAND_TEXT[r.band]}</td>
              </tr>
            ));
            return [topRow, ...children];
          })}
          {!limit && data.other ? (
            <tr>
              <td className="rank tabular text-sm">{shown.length + 1}</td>
              <td>
                <span className="font-medium">Everything else (fields with fewer than five people each)</span>
                <Bar pct={data.other.pct} i={shown.length} />
                <span className="mt-1 block text-xs text-ink-2 sm:hidden">{BAND_TEXT[data.other.band]}</span>
              </td>
              <td className="num font-semibold">{share(data.other.pct)}</td>
              <td className="num hidden text-sm text-ink-2 sm:table-cell">{BAND_TEXT[data.other.band]}</td>
            </tr>
          ) : null}
        </tbody>
      </table>
      {limit && hidden > 0 ? (
        <p className="lock mt-4">
          {hidden} more {hidden === 1 ? "row is" : "rows are"} hidden.{" "}
          <Link href={lockedHref} className="font-semibold text-accent-ink underline">
            Add your path (under 3 minutes) to unlock the full breakdown
          </Link>
          .
        </p>
      ) : null}
      <p className="note mt-3">
        Based on {BAND_TEXT[data.total]} with verified paths
        <Ref n={1} />. Employers are named once 15 or more verified people have worked there; smaller ones, and people who didn&apos;t name
        theirs, are counted together by kind. Nothing under five people is listed, and shares are rounded to 5%
        <Ref n={2} />.
      </p>
    </div>
  );
}

/** One field opened up (?field=…): how it went for the people in it, and where they went after that. */
export function FieldDrill({
  drill,
  backHref,
  context,
  goalLabel,
}: {
  drill: { row: BreakdownRow; after: FieldBreakdown };
  backHref: string;
  context: string; // "after Evercore", "after no offer in Investment Banking", "first jobs at UChicago"
  goalLabel?: string;
}) {
  const { row, after } = drill;
  return (
    <section className="mt-10 border-t-2 border-ink pt-6" id="field">
      <p className="note">
        <Link href={backHref} className="font-semibold text-accent-ink underline">
          ← All fields
        </Link>
      </p>
      <h2 className="section-head mt-3">
        {row.label}, {context}
      </h2>
      <p className="mt-2">
        {BAND_TEXT[row.band]}, {share(row.pct)} of the moves in this list.
      </p>
      <div className="mt-2">
        {row.detail ? <Detail d={row.detail} goalLabel={goalLabel} /> : null}
      </div>
      <h3 className="mt-8 text-base">Where they went after that</h3>
      <div className="mt-3">
        <FieldBreakdownTable data={after} caption={`Where people went after ${row.label}`} goalLabel={goalLabel} />
      </div>
    </section>
  );
}

/** Plan B: the first jobs after no offer, ranked by how often they led back to the goal. */
export function RoutesBack({ data, goalLabel, fieldHref }: { data: FieldBreakdown; goalLabel: string; fieldHref?: (key: string) => string }) {
  if (data.status !== "ok") return null;
  const ranked = data.rows.filter((r) => r.detail?.goal).sort((a, b) => b.detail!.goal!.pct - a.detail!.goal!.pct || b.pct - a.pct);
  if (ranked.length < 2) return null;
  return (
    <div>
      <table className="league">
        <caption className="sr-only">First jobs ranked by how often they led to {goalLabel}</caption>
        <thead>
          <tr>
            <th scope="col" className="rank">
              <span className="sr-only">Rank</span>
            </th>
            <th scope="col">First job after no offer</th>
            <th scope="col" className="num">
              Got in later
            </th>
            <th scope="col" className="num hidden sm:table-cell">
              People
            </th>
          </tr>
        </thead>
        <tbody>
          {ranked.map((r, i) => {
            const g = r.detail!.goal!;
            return (
              <tr key={r.key}>
                <td className="rank tabular text-sm">{i + 1}</td>
                <td>
                  {fieldHref ? (
                    <Link href={fieldHref(r.key)} className="font-medium text-ink underline decoration-rule underline-offset-2 hover:text-accent-ink">
                      {r.label}
                    </Link>
                  ) : (
                    <span className="font-medium">{r.label}</span>
                  )}
                  <Bar pct={g.pct} i={i} />
                  <span className="mt-1 block text-xs text-ink-2">
                    {g.lo}–{g.hi}% likely range{g.years !== null ? `; a median of ${years(g.years)} later` : ""}
                  </span>
                </td>
                <td className="num font-semibold">{g.pct}%</td>
                <td className="num hidden text-sm text-ink-2 sm:table-cell">{BAND_TEXT[r.band]}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="note mt-3">
        Of the people who started in each field after no offer, the share whose path later reached {goalLabel}. The range is a 90% interval:
        with few people it is wide, so read it as a direction, not a promise.
      </p>
    </div>
  );
}

/** The "people like me" filters (D-076): a plain GET form, so every filtered view has its own link. */
export function PeopleFilterForm({
  filter,
  majors,
  aims = [],
  showTier = true,
  clearHref,
  note,
}: {
  filter: { tier: number | null; major: string | null; gpa: string | null; aim?: number | null };
  majors: { value: string; label: string }[];
  aims?: { value: string; label: string }[]; // goals people aimed for (Plan A)
  showTier?: boolean;
  clearHref: string;
  note?: string;
}) {
  const filtered = Boolean(filter.tier || filter.major || filter.gpa || filter.aim);
  return (
    <form method="get" className="mt-8 flex flex-wrap items-end gap-3 border-y border-rule py-4">
      {showTier ? (
        <label className="min-w-44 flex-1 sm:flex-none">
          <span className="label">School tier</span>
          <select name="tier" defaultValue={filter.tier ?? ""} className="field">
            <option value="">All schools</option>
            {[1, 2, 3, 4].map((t) => (
              <option key={t} value={t}>
                {TIER_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {majors.length ? (
        <label className="min-w-44 flex-1 sm:flex-none">
          <span className="label">Major</span>
          <select name="major" defaultValue={filter.major ?? ""} className="field">
            <option value="">All majors</option>
            {majors.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="min-w-44 flex-1 sm:flex-none">
        <span className="label">GPA band</span>
        <select name="gpa" defaultValue={filter.gpa ?? ""} className="field">
          <option value="">All GPAs</option>
          {Object.entries(GPA_LABELS).map(([g, label]) => (
            <option key={g} value={g}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {aims.length ? (
        <label className="min-w-44 flex-1 sm:flex-none">
          <span className="label">Aimed for</span>
          <select name="aim" defaultValue={filter.aim ?? ""} className="field">
            <option value="">Any goal</option>
            {aims.map((a) => (
              <option key={a.value} value={a.value}>
                {a.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <button className="btn">Show people like me</button>
      {filtered ? (
        <Link href={clearHref} className="btn-quiet text-ink-2">
          Clear filters
        </Link>
      ) : null}
      {note ? <p className="note w-full">{note}</p> : null}
    </form>
  );
}
