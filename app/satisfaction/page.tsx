// The Aheadways Career Regret and Satisfaction Index (brief §5): public totals from private check-ins.
import Link from "next/link";
import { BAND_TEXT, Ref } from "@/components/Distribution";
import { PageHead } from "@/components/ExitsView";
import { Breakdown, DemoBanner, Section, Tag } from "@/components/Insight";
import { loadCohort } from "@/lib/cohort";
import { getDb } from "@/lib/db";
import { overall, regretTargets, satisfactionIndex, type Dimension, type IndexRow } from "@/lib/satisfaction";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Career Regret and Satisfaction Index: would people choose their path again?",
  description: "Would bankers, consultants, engineers and others choose the same path again? Expectations vs reality, work-life balance, pay satisfaction and intent to leave, by industry, role, employer and university.",
};
const DIMS: [Dimension, string][] = [["industry", "By industry"], ["role", "By role"], ["employer", "By employer"], ["school", "By university"]];

function IndexTable({ rows, head }: { rows: IndexRow[]; head: string }) {
  if (!rows.length) return <p className="empty">No group has five verified check-ins yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="league">
        <thead>
          <tr>
            <th scope="col">{head}</th>
            <th scope="col" className="num">Would choose again</th>
            <th scope="col" className="num">Better than expected</th>
            <th scope="col" className="num">Worse</th>
            <th scope="col" className="num">Work-life (of 5)</th>
            <th scope="col" className="num">Pay satisfaction</th>
            <th scope="col" className="num">Leaving within a year</th>
            <th scope="col" className="num">People</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="font-medium">{r.href ? <Link href={r.href} className="hover:underline">{r.label}</Link> : r.label}</td>
              <td className="num font-semibold">{r.again}%</td>
              <td className="num">{r.better}%</td>
              <td className="num">{r.worse}%</td>
              <td className="num">{r.workLife ?? "–"}</td>
              <td className="num">{r.pay ?? "–"}</td>
              <td className="num">{r.leaving}%</td>
              <td className="num text-sm text-ink-2">{BAND_TEXT[r.band]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function SatisfactionPage({ searchParams }: { searchParams: Promise<{ by?: string }> }) {
  const by = ((await searchParams).by ?? "industry") as Dimension;
  const dim = DIMS.some(([d]) => d === by) ? by : "industry";
  const cohort = await loadCohort(await getDb());
  const rows = satisfactionIndex(cohort, dim);
  return (
    <div>
      <PageHead title="Would they choose it again?">
        <p className="standfirst mt-4">The Aheadways Satisfaction Index: what people say, privately and over time, about the paths they took. Expectations against reality, work-life balance, pay and whether they plan to leave.</p>
      </PageHead>
      <div className="mt-10 space-y-12">
        <DemoBanner show={cohort.demo} />
        <Section title="The index" tag="self">
          <nav aria-label="Group by" className="flex flex-wrap gap-2">
            {DIMS.map(([d, label]) => (
              <Link key={d} href={`/satisfaction?by=${d}`} aria-pressed={d === dim} className="seg inline-block no-underline">{label}</Link>
            ))}
          </nav>
          <IndexTable rows={rows} head={DIMS.find(([d]) => d === dim)![1].replace("By ", "").replace(/^./, (c) => c.toUpperCase())} />
          <p className="note">
            Each person counts once, by their latest check-in. Groups need five verified people<Ref n={1} />; employers with fewer than 15 verified paths are grouped by type<Ref n={3} />. Shares are rounded to 5%<Ref n={2} />; scores are medians.
          </p>
        </Section>
        <div className="grid gap-12 lg:grid-cols-2">
          <Section title="Everyone, together" tag="self">
            <Breakdown dist={overall(cohort)} head="Answer" />
          </Section>
          <Section title="If they could choose again" tag="self" lede="Among people who wouldn't, or aren't sure, what they'd pick instead.">
            <Breakdown dist={regretTargets(cohort)} head="Instead" />
          </Section>
        </div>
        <p className="lock">
          Working, or a few years in? <Link href="/checkin" className="font-semibold text-accent-ink underline">Add your two-minute check-in</Link>. <Tag kind="self" /> It&apos;s private: only totals like these are shown.
        </p>
      </div>
    </div>
  );
}
