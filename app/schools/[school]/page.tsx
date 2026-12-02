import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CensusPanel } from "@/components/CensusPanel";
import { CopyLink } from "@/components/CopyLink";
import { Ref } from "@/components/Distribution";
import { PageHead } from "@/components/ExitsView";
import { pseoIndustriesForSchool } from "@/lib/census";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/env";
import { getSchool } from "@/lib/queries";
import { countryName } from "@/lib/taxonomy";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ school: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const view = await getSchool(await getDb(), (await params).school);
  if (view.status === "not_found") return { title: "Not found" };
  return { title: `${view.school.name}: paths mapped`, description: `How many career paths ${view.school.name} students have mapped on Exits, by track.` };
}

export default async function SchoolPage({ params }: Props) {
  const db = await getDb();
  const view = await getSchool(db, (await params).school);
  if (view.status === "not_found") notFound();
  const s = view.school;
  const pseo = s.opeid ? await pseoIndustriesForSchool(db, s.opeid) : null;
  const invite = `${siteUrl()}/submit?ref=${encodeURIComponent(`school:${s.slug}`)}&school=${s.id}`;
  const place = [s.city, s.country === "US" ? s.state : s.state ? `${s.state}, ${countryName(s.country)}` : countryName(s.country)].filter(Boolean).join(", ");
  const host = s.website ? s.website.replace(/^https?:\/\//, "").replace(/\/$/, "") : null;
  return (
    <article>
      <PageHead title={s.name} dateline={["School", place, host].filter((x): x is string => Boolean(x))} />

      <div className="mt-10 grid gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <section className="min-w-0">
          <h2 className="section-head">Coverage by track</h2>
          <table className="league mt-4">
            <caption className="sr-only">Verified paths by track</caption>
            <thead>
              <tr>
                <th scope="col">Track</th>
                <th scope="col" className="num">
                  Verified paths
                </th>
              </tr>
            </thead>
            <tbody>
              {view.coverage.map((c) => (
                <tr key={c.slug}>
                  <td>{c.track}</td>
                  <td className="num">{c.cell.status === "ok" ? c.cell.band.replace("-", "–") : <span className="text-ink-2">Under 5</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="note mt-3">
            Counts are ranges of verified paths
            <Ref n={1} />.
          </p>
        </section>

        <aside className="space-y-10">
          <dl className="border-t-2 border-ink">
            <div className="flex items-baseline justify-between gap-4 border-b border-rule py-2.5">
              <dt className="text-sm text-ink-2">Paths mapped (verified)</dt>
              <dd className="tabular font-serif text-xl font-semibold">{view.paths.status === "ok" ? view.paths.band.replace("-", "–") : "Under 5"}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 border-b border-rule py-2.5">
              <dt className="text-sm text-ink-2">Rank by coverage</dt>
              <dd className="tabular text-right font-serif text-xl font-semibold">{view.rank ? `${view.rank} of ${view.rankedSchools}` : "Not ranked yet"}</dd>
            </div>
          </dl>
          <section>
            <h3 className="border-t-2 border-ink pt-3 text-base">Club leaders: get your members mapped</h3>
            <p className="mt-2 text-ink-2">Share this link. Submissions from it count toward {s.name}&apos;s coverage.</p>
            <div className="mt-3">
              <CopyLink url={invite} />
            </div>
          </section>
        </aside>
      </div>

      {pseo ? (
        <CensusPanel
          title={`Where ${s.name} graduates work one year out, by industry`}
          note={`Graduation cohort starting ${pseo.cohort}, all majors.`}
          items={pseo.items}
          source={pseo.source}
        />
      ) : null}
    </article>
  );
}
