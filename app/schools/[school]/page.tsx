import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CensusPanel } from "@/components/CensusPanel";
import { CopyLink } from "@/components/CopyLink";
import { pseoIndustriesForSchool } from "@/lib/census";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/env";
import { getSchool } from "@/lib/queries";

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
  const pseo = view.school.opeid ? await pseoIndustriesForSchool(db, view.school.opeid) : null;
  const invite = `${siteUrl()}/submit?ref=${encodeURIComponent(`school:${view.school.slug}`)}&school=${view.school.id}`;
  return (
    <article>
      <p className="text-sm uppercase tracking-wide text-muted">School dashboard{view.school.state ? ` · ${view.school.state}` : ""}</p>
      <h1 className="mt-1 text-3xl font-semibold sm:text-4xl">{view.school.name}</h1>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-rule bg-card p-4">
          <div className="text-xs text-muted">Paths mapped (verified)</div>
          <div className="mt-1 font-serif text-2xl">{view.paths.status === "ok" ? view.paths.band.replace("-", "–") : "Under 5"}</div>
        </div>
        <div className="rounded-lg border border-rule bg-card p-4">
          <div className="text-xs text-muted">National rank by coverage</div>
          <div className="mt-1 font-serif text-2xl">{view.rank ? `#${view.rank}` : "Not ranked yet"}</div>
          {view.rank ? <div className="text-xs text-muted">of {view.rankedSchools} schools</div> : null}
        </div>
      </div>

      <section className="mt-8">
        <h2 className="text-2xl font-semibold">Coverage by track</h2>
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="border-b border-rule text-left text-muted">
              <th className="py-2 font-normal">Track</th>
              <th className="py-2 font-normal">Verified paths</th>
            </tr>
          </thead>
          <tbody>
            {view.coverage.map((c) => (
              <tr key={c.slug} className="border-b border-rule/60">
                <td className="py-2">{c.track}</td>
                <td className="py-2">{c.cell.status === "ok" ? c.cell.band.replace("-", "–") : <span className="text-muted">Under 5</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="mt-8 rounded-lg bg-accent-soft p-4">
        <h2 className="text-lg font-semibold">Club leaders: get your members mapped</h2>
        <p className="mt-1 text-sm">Share this link. Submissions from it count toward {view.school.name}&apos;s coverage and rank.</p>
        <div className="mt-3">
          <CopyLink url={invite} />
        </div>
      </section>

      {pseo ? (
        <CensusPanel
          title={`Where ${view.school.name} graduates work one year out, by industry`}
          note={`Graduation cohort starting ${pseo.cohort}, all majors.`}
          items={pseo.items}
          source={pseo.source}
        />
      ) : null}
    </article>
  );
}
