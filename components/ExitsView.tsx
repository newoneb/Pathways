// F2 page body for a firm or group. Free view: top 3 destinations; full view after a submission.
import Link from "next/link";
import type { ReactNode } from "react";
import { CensusPanel } from "./CensusPanel";
import { FieldBreakdownTable, FieldDrill, PeopleFilterForm } from "./FieldBreakdown";
import { BAND_TEXT, Distribution, Ref, Suppressed } from "./Distribution";
import { Sankey } from "./Sankey";
import { type Explore, exploreHref, isFiltered } from "@/lib/explore";
import type { ExitsView as View, NodeSummary } from "@/lib/queries";

const FREE_ITEMS = 3;
/** Ranges read with an en dash: "100-150k" → "100–150k". */
const dash = (v: string) => v.replace(/(\d)-(\d)/g, "$1–$2");

export function PageHead({ title, dateline, children }: { title: string; dateline?: string[]; children?: ReactNode }) {
  return (
    <header className="max-w-4xl">
      <h1 className="headline">{title}</h1>
      {dateline && dateline.length ? <p className="dateline mt-3">{dateline.join(" · ")}</p> : null}
      {children}
    </header>
  );
}

function Facts({ s }: { s: NodeSummary }) {
  const facts = [
    s.people.status === "ok" ? { k: "Verified paths", v: BAND_TEXT[s.people.band], ref: 1 as const } : null,
    s.medianYears !== null ? { k: "Median time before moving on", v: `${s.medianYears} ${s.medianYears === 1 ? "year" : "years"}` } : null,
    s.optionality !== null ? { k: "Optionality", v: `${s.optionality} of 100` } : null,
    s.medianCompBand ? { k: "Median pay band", v: dash(s.medianCompBand) } : null,
    s.medianSatisfaction !== null ? { k: "Median satisfaction", v: `${s.medianSatisfaction} of 5` } : null,
    s.medianHoursBand ? { k: "Median weekly hours", v: dash(s.medianHoursBand) } : null,
  ].filter(Boolean) as { k: string; v: string; ref?: 1 | 2 | 3 }[];
  return (
    <dl className="border-t-2 border-ink">
      {facts.map((f) => (
        <div key={f.k} className="flex items-baseline justify-between gap-4 border-b border-rule py-2.5">
          <dt className="text-sm text-ink-2">{f.k}</dt>
          <dd className="tabular text-right font-display text-xl font-semibold">
            {f.v}
            {f.ref ? <Ref n={f.ref} /> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function ExitsBody({
  view,
  full,
  census,
  explore,
  path,
}: {
  view: Extract<View, { status: "ok" }>;
  full: boolean;
  census: { items: { label: string; pct: number }[]; source: string; quarter: string; sector: string } | null;
  explore: Explore; // fields with details, filters and the opened field (D-076)
  path: string; // this page's path, for filter and field links
}) {
  const title = view.groupName ? `${view.orgName}, ${view.groupName}` : view.orgName;
  const dest = view.destinations;
  const fields = explore.fields;
  const fieldHref = (key: string) => exploreHref(path, explore.filter, key);
  // The flow chart follows the fields (D-076); the roles table below still lists every next role.
  const flows =
    fields.status === "ok"
      ? [
          ...fields.rows.slice(0, full ? 8 : FREE_ITEMS).map((r) => ({ label: r.label, pct: r.pct })),
          ...(full && fields.other ? [{ label: "Everything else", pct: fields.other.pct }] : []),
        ]
      : dest.status === "ok"
        ? dest.items.slice(0, full ? 8 : FREE_ITEMS).map((i) => ({ label: i.label, pct: i.pct }))
        : [];
  return (
    <article>
      <PageHead title={`Where people go after ${title}`} dateline={view.dateline} />
      <div className="mt-10 grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0">
          <h2 className="section-head">Where they went next</h2>
          <p className="note mt-1">
            By field, with the employers and roles inside each, and how it went. A move to another job at {view.orgName} counts too. Open a field to see
            where people went after it.
          </p>
          <PeopleFilterForm filter={explore.filter} majors={explore.majors} aims={explore.aims} clearHref={path} note={isFiltered(explore.filter) ? "Filters apply to this table and the one you open from it." : undefined} />
          {flows.length >= 2 && !isFiltered(explore.filter) ? <Sankey source={title} flows={flows} /> : null}
          <div className="mt-4">
            <FieldBreakdownTable data={fields} limit={full ? undefined : FREE_ITEMS} caption={`Fields people moved into after ${title}`} fieldHref={full ? fieldHref : undefined} />
          </div>
          {view.gradSchool ? <p className="mt-4">{view.gradSchool.pct}% went to graduate school next.</p> : null}
          {explore.drill && full ? <FieldDrill drill={explore.drill} backHref={exploreHref(path, explore.filter)} context={`after ${title}`} /> : null}
          <h2 className="section-head mt-12">Every next role</h2>
          <div className="mt-4">
            <Distribution dist={dest} limit={full ? undefined : FREE_ITEMS} caption={`Next roles after ${title}`} />
          </div>
        </div>
        <aside className="space-y-8">
          <Facts s={view.summary} />
          {view.summary.optionality !== null ? (
            <p className="note">
              Optionality is how spread out the next moves are (entropy, scaled 0–100 against comparable firms). It sits beside pay and
              satisfaction rather than being combined with them, so you weigh the trade-off.
            </p>
          ) : null}
          {view.groups.length > 0 && !view.groupName ? (
            <nav aria-label="Groups">
              <h3 className="border-t-2 border-ink pt-3 text-base">By group</h3>
              <ul className="mt-1">
                {view.groups.map((g) => (
                  <li key={g.slug} className="border-b border-rule">
                    <Link href={`/exits/${view.orgSlug}/${g.slug}`} className="flex min-h-11 items-center no-underline hover:text-accent-ink hover:underline">
                      {g.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
        </aside>
      </div>

      {census ? (
        <CensusPanel
          title={`Where workers in ${census.sector} move next, across all U.S. employers`}
          note={`Industry-level job-to-job moves, ${census.quarter}. Not specific to ${view.orgName}.`}
          items={census.items}
          source={census.source}
        />
      ) : null}
    </article>
  );
}

export function RolledUp({ orgName, groupName, dateline }: { orgName: string; orgTypeLabel: string; groupName?: string; dateline?: string[] }) {
  return (
    <article>
      <PageHead title={groupName ? `Where people go after ${orgName}, ${groupName}` : `Where people go after ${orgName}`} dateline={dateline} />
      <div className="mt-8 max-w-2xl">
        <Suppressed message="Not enough data yet for this one on its own. Firms and groups with fewer than 15 verified paths are shown only as part of their category, so nobody can be singled out. Add your path to help unlock it." />
      </div>
    </article>
  );
}
