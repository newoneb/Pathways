// "What happened when Plan A didn't work?" (D-063): a shareable report for one school and one goal.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyLink } from "@/components/CopyLink";
import { DecisionPrompt } from "@/components/DecisionPrompt";
import { PageHead } from "@/components/ExitsView";
import { RateFigure } from "@/components/Insight";
import { BAND_TEXT, Ref } from "@/components/Distribution";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/env";
import { countEvent } from "@/lib/events";
import { cardRows, loadPlanBReport, reportTracks } from "@/lib/report";
import { loadCohort } from "@/lib/cohort";
import { withVia } from "@/lib/via";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ school: string; track: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { school, track } = await params;
  const view = await loadPlanBReport(await getDb(), school, track);
  if (view.status === "not_found") return { title: "Not found" };
  const who = view.school?.name ?? "Students";
  const image = `/api/reports/${school}/${track}?size=wide`;
  return {
    title: `${who}: what happened when ${view.track.name} didn't work out`,
    description: `Where ${view.report.scopeLabel} who tried for ${view.track.name} and got no offer went instead, and how it turned out. Verified paths, five people or more behind every figure.`,
    openGraph: { images: [{ url: image, width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", images: [image] },
  };
}

export default async function ReportPage({ params }: Props) {
  const { school: schoolSlug, track: trackSlug } = await params;
  const db = await getDb();
  const view = await loadPlanBReport(db, schoolSlug, trackSlug);
  if (view.status === "not_found") notFound();
  await countEvent(db, "share_view");
  const { school, track, report } = view;
  const rows = cardRows(report.instead, 6);
  const url = `${siteUrl()}/reports/${schoolSlug}/${trackSlug}`;
  const image = `/api/reports/${schoolSlug}/${trackSlug}`;
  const others = reportTracks(await loadCohort(db), school?.id ?? null).filter((t) => t.slug !== track.slug).slice(0, 8);
  const ref = encodeURIComponent(school ? `school:${school.slug}` : "report");
  const fellBack = school && report.scope !== "school";
  return (
    <article>
      <PageHead title="What happened when Plan A didn't work?" dateline={[school ? school.name : "All schools", "Recruiting report", track.name]}>
        <p className="standfirst mt-4">
          Where {report.scopeLabel} who tried for {track.name} and got no offer went instead, and how it turned out.
        </p>
      </PageHead>

      {fellBack ? (
        <div className="empty mt-8 max-w-3xl space-y-2">
          <p>
            <strong className="font-semibold">{school!.name}&apos;s own report isn&apos;t unlocked yet.</strong> It opens once five verified {school!.name} students who
            tried for {track.name} share their path. Until then, this shows {report.scopeLabel}.
          </p>
          <p>
            <Link href={`/submit?ref=${ref}${school ? `&school=${school.id}` : ""}`} className="font-semibold text-accent-ink underline">Add your path</Link> (about three
            minutes, anonymous), or send this page to people from your school who went through it.
          </p>
        </div>
      ) : null}

      <div className="mt-10 grid gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="min-w-0">
          <h2 className="section-head">Where they went instead</h2>
          {rows.length ? (
            <>
              <ol className="mt-5 space-y-4" data-testid="report-rows">
                {rows.map((r) => (
                  <li key={r.label}>
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="text-lg">{r.label}</span>
                      <span className="tabular font-display text-2xl font-semibold">{r.pct}%</span>
                    </div>
                    <div className="mt-1.5 h-3 bg-rule" aria-hidden>
                      <div className="h-3 bg-accent" style={{ width: `${Math.max(2, r.pct)}%` }} />
                    </div>
                  </li>
                ))}
              </ol>
              {report.instead.status === "ok" ? (
                <p className="note mt-4">
                  Based on {BAND_TEXT[report.instead.total]} with verified paths
                  <Ref n={1} />. Shares are rounded to 5%
                  <Ref n={2} />. Groups such as “Finance” count destinations too rare to list on their own.
                </p>
              ) : null}
              <p className="mt-8 font-display text-2xl">Your first choice doesn&apos;t have to be your final destination.</p>
            </>
          ) : (
            <div className="empty mt-4">
              Not enough paths yet: this needs five verified people who tried for {track.name} and didn&apos;t get an offer.{" "}
              <Link href={`/submit?ref=${ref}`} className="font-semibold text-accent-ink underline">Add your path</Link> to help unlock it.
            </div>
          )}
        </section>

        <aside className="space-y-6">
          <RateFigure rate={report.tried} label={`Got an offer, of everyone who tried for ${track.name}`} small />
          <RateFigure rate={report.later} label={`Of those who didn't, made it into ${track.name} later`} small />
          <RateFigure rate={report.again} label="Of those who didn't, would choose the same path again" small />
        </aside>
      </div>

      <section className="mt-14 grid gap-x-14 gap-y-8 border-t-2 border-ink pt-6 lg:grid-cols-[minmax(0,1fr)_20rem]" aria-labelledby="share">
        <div>
          <h2 id="share" className="text-2xl">Share this report</h2>
          <p className="mt-2 text-ink-2">The picture below is what people see when you post the link. Download it for a story or a group chat.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${image}?size=wide`} alt={`Report card: where ${report.scopeLabel} who didn't get ${track.name} went instead`} width={1200} height={630} className="mt-4 h-auto w-full max-w-2xl border border-rule" />
          <div className="mt-4 flex flex-wrap gap-3">
            <a className="btn" href={`${image}?size=story&download=1`}>Download for a story</a>
            <a className="btn-quiet underline" href={`${image}?size=square&download=1`}>Square image</a>
          </div>
        </div>
        <div className="space-y-6">
          <CopyLink url={withVia(url, "report")} label="Copy link" />
          {others.length ? (
            <nav aria-label="Other goals">
              <h3 className="border-t border-rule pt-3 text-base">Other goals{school ? ` at ${school.name}` : ""}</h3>
              <ul className="mt-1">
                {others.map((t) => (
                  <li key={t.slug} className="border-b border-rule">
                    <Link href={`/reports/${schoolSlug}/${t.slug}`} className="flex min-h-11 items-center no-underline hover:underline">Didn&apos;t get {t.name}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
          {school ? (
            <p className="text-sm">
              <Link href={`/reports/all/${track.slug}`} className="underline">The same report for all schools</Link> ·{" "}
              <Link href={`/schools/${school.slug}`} className="underline">{school.name} recruiting census</Link>
            </p>
          ) : (
            <p className="text-sm">
              <Link href="/schools" className="underline">Find your school</Link> to see it for your campus.
            </p>
          )}
        </div>
      </section>

      <DecisionPrompt page={`report:${track.slug}`} />
    </article>
  );
}
