// F2 page body for a firm or group. Free view: top 3 destinations; full view after a submission.
import Link from "next/link";
import { CensusPanel } from "./CensusPanel";
import { Distribution, Suppressed } from "./Distribution";
import { Sankey } from "./Sankey";
import type { ExitsView as View, NodeSummary } from "@/lib/queries";

const FREE_ITEMS = 3;

function Facts({ s }: { s: NodeSummary }) {
  const facts = [
    s.people.status === "ok" ? { k: "Verified paths", v: `${s.people.band.replace("-", "–")} people` } : null,
    s.medianYears !== null ? { k: "Median time before moving on", v: `${s.medianYears} ${s.medianYears === 1 ? "year" : "years"}` } : null,
    s.optionality !== null ? { k: "Optionality", v: `${s.optionality} / 100` } : null,
    s.medianCompBand ? { k: "Median pay band", v: s.medianCompBand } : null,
    s.medianSatisfaction !== null ? { k: "Median satisfaction", v: `${s.medianSatisfaction} / 5` } : null,
    s.medianHoursBand ? { k: "Median weekly hours", v: s.medianHoursBand } : null,
  ].filter(Boolean) as { k: string; v: string }[];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {facts.map((f) => (
        <div key={f.k} className="rounded-lg border border-rule bg-card p-3">
          <dt className="text-xs text-muted">{f.k}</dt>
          <dd className="mt-1 font-serif text-lg">{f.v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ExitsBody({
  view,
  full,
  census,
}: {
  view: Extract<View, { status: "ok" }>;
  full: boolean;
  census: { items: { label: string; pct: number }[]; source: string; quarter: string; sector: string } | null;
}) {
  const title = view.groupName ? `${view.orgName} · ${view.groupName}` : view.orgName;
  const dest = view.destinations;
  const flows =
    dest.status === "ok"
      ? [
          ...dest.items.slice(0, full ? 8 : FREE_ITEMS).map((i) => ({ label: i.label, pct: i.pct })),
          ...(full && dest.other ? [{ label: "Other paths (combined)", pct: dest.other.pct }] : []),
        ]
      : [];
  return (
    <article>
      <p className="text-sm uppercase tracking-wide text-muted">{view.orgTypeLabel}</p>
      <h1 className="mt-1 text-3xl font-semibold sm:text-4xl">Where people go after {title}</h1>
      <div className="mt-5">
        <Facts s={view.summary} />
      </div>
      {view.summary.optionality !== null ? (
        <p className="mt-2 text-xs text-muted">
          Optionality measures how many different places people go next (entropy of next moves, 0–100 across comparable firms). It&apos;s shown next to pay and
          satisfaction, not combined with them: you weigh the trade-offs.
        </p>
      ) : null}

      <section className="mt-8">
        <h2 className="text-2xl font-semibold">Next roles</h2>
        {flows.length >= 2 ? <Sankey source={title} flows={flows} /> : null}
        <Distribution dist={dest} limit={full ? undefined : FREE_ITEMS} />
        {view.gradSchool ? <p className="mt-3 text-sm">{view.gradSchool.pct}% went to graduate school next.</p> : null}
      </section>

      {view.groups.length > 0 && !view.groupName ? (
        <section className="mt-8">
          <h2 className="text-xl font-semibold">By group</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {view.groups.map((g) => (
              <li key={g.slug}>
                <Link href={`/exits/${view.orgSlug}/${g.slug}`} className="inline-block rounded-full border border-rule bg-card px-3 py-1 text-sm hover:border-accent">
                  {g.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {census ? (
        <CensusPanel
          title={`Where workers in ${census.sector} move next (all U.S. employers)`}
          note={`Industry-level job-to-job moves, ${census.quarter}. Not specific to ${view.orgName}.`}
          items={census.items}
          source={census.source}
        />
      ) : null}
    </article>
  );
}

export function RolledUp({ orgName, orgTypeLabel, groupName }: { orgName: string; orgTypeLabel: string; groupName?: string }) {
  return (
    <article>
      <p className="text-sm uppercase tracking-wide text-muted">{orgTypeLabel}</p>
      <h1 className="mt-1 text-3xl font-semibold">{groupName ? `${orgName} · ${groupName}` : orgName}</h1>
      <div className="mt-6">
        <Suppressed message="Not enough data yet for this one on its own. Firms and groups with fewer than 15 verified paths are shown only as part of their category, so nobody can be singled out. Add your path to help unlock this." />
      </div>
    </article>
  );
}
