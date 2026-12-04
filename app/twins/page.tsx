// Career Twins (brief §1): people who started where you are, and how it actually went for them.
import { DecisionPrompt } from "@/components/DecisionPrompt";
import type { Metadata } from "next";
import Link from "next/link";
import { CensusPanel } from "@/components/CensusPanel";
import { CopyLink } from "@/components/CopyLink";
import { PageHead } from "@/components/ExitsView";
import { Breakdown, DemoBanner, Fact, NotEnough, RateFigure, ReliabilityLine, Section, Tag } from "@/components/Insight";
import { SaveLink } from "@/components/SaveLink";
import { TwinsForm } from "@/components/TwinsForm";
import { pseoIndustriesForSchool } from "@/lib/census";
import { loadCohort } from "@/lib/cohort";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/env";
import { countEvent } from "@/lib/events";
import { schoolById, schoolTier, trackOptions } from "@/lib/queries";
import { currentUserId, hasFullAccess } from "@/lib/session";
import { encodeShare } from "@/lib/share";
import { CIP2, GPA_BANDS } from "@/lib/taxonomy";
import { parseTwins, relaxations, twinsHref, twinsReport } from "@/lib/twins";
import { withVia } from "@/lib/via";

export const dynamic = "force-dynamic";
type SP = Record<string, string | string[] | undefined>;
const one = (sp: SP, k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : sp[k]) ?? "";
const dash = (v: string) => v.replace(/(\d)-(\d)/g, "$1–$2");

async function load(sp: SP) {
  const db = await getDb();
  const schoolId = /^\d+$/.test(one(sp, "school")) ? Number(one(sp, "school")) : null;
  const s = schoolId ? await schoolById(db, schoolId) : null;
  const school = s ? { id: s.id, name: s.name, tier: await schoolTier(db, s.id), opeid: s.opeid } : null;
  const q = parseTwins(sp, school);
  if (!q.gpa || !(GPA_BANDS as readonly string[]).includes(q.gpa)) q.gpa = null;
  const ran = Boolean(q.major || q.gpa || q.schoolId || q.trackId);
  const cohort = await loadCohort(db);
  return { db, school, q, ran, cohort, tracks: await trackOptions(db) };
}

export async function generateMetadata({ searchParams }: { searchParams: Promise<SP> }): Promise<Metadata> {
  const { q, ran, cohort } = await load(await searchParams);
  const title = "Career Twins: where people like you actually ended up";
  if (!ran) return { title, description: "Real outcomes from people with your background, including the ones whose first plan didn't work out." };
  const r = twinsReport(cohort, q);
  const y1 = r.horizons[0].roles;
  const items = y1.status === "ok" ? y1.items.slice(0, 3).map((i) => ({ label: i.key.split(" · ")[0], pct: i.pct })) : [];
  const d = items.length ? encodeShare(items) : null;
  const description = items.length ? `People like me were, one year out: ${items.map((i) => `${i.label} (${i.pct}%)`).join(", ")}.` : "Real outcomes from people with a similar background.";
  const image = d ? `/api/og?d=${encodeURIComponent(d)}` : "/api/og";
  return { title, description, openGraph: { title, description, images: [{ url: image, width: 1200, height: 630 }] }, twitter: { card: "summary_large_image", title, description, images: [image] } };
}

export default async function TwinsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { db, school, q, ran, cohort, tracks } = await load(sp);
  const full = await hasFullAccess();
  const signedIn = Boolean(await currentUserId());
  const limit = full ? undefined : 3;
  const report = ran ? twinsReport(cohort, q) : null;
  if (ran) await countEvent(db, "twins_run");
  const ok = report?.reliability.status === "ok";
  const widen = report && !ok ? relaxations(q, cohort) : [];
  const pseo = report && !ok && school?.opeid && q.major ? await pseoIndustriesForSchool(db, school.opeid, q.major) : null;
  const href = twinsHref(q);
  const y1 = report && ok ? report.horizons[0].roles : null;
  const shareToken = y1 && y1.status === "ok" && y1.items.length ? encodeShare(y1.items.slice(0, 3).map((i) => ({ label: i.key.split(" · ")[0], pct: i.pct }))) : null;
  const trackName = q.trackId ? tracks.find((t) => t.id === q.trackId)?.name : null;

  return (
    <div>
      <PageHead title="Career Twins">
        <p className="standfirst mt-4">
          People who started where you are: same kind of school, major, grades and goal. See where they were one, three and five years later, what they tried for, what didn&apos;t work out, and whether they&apos;d do it again.
        </p>
      </PageHead>
      <div className="mt-10 grid gap-x-14 gap-y-12 lg:grid-cols-[21rem_minmax(0,1fr)]">
        <div className={report ? "order-last lg:order-none" : undefined}>
          <TwinsForm
            tracks={tracks}
            defaults={{
              school: { id: school?.id ?? null, label: school?.name ?? "" }, major: q.major ?? "45", gpa: q.gpa ?? "3.4-3.69", track: q.trackId ? String(q.trackId) : "", first: q.firstType ?? "",
              sm: q.schoolMode, gm: q.gpaMode, um: q.useMajor, ut: q.useTrack, uf: q.useFirst,
            }}
          />
        </div>

        <div className="min-w-0 space-y-12">
          {!report ? (
            <div className="empty">Fill in where you&apos;re starting from and press &ldquo;Show my career twins&rdquo;. The page address becomes your report, so you can share or bookmark it.</div>
          ) : null}
          {report ? <DemoBanner show={report.demo} /> : null}

          {report ? (
            <div className="space-y-2">
              <p className="text-lg">
                <strong>Your twins:</strong> people who {report.matched.length ? report.matched.join(", ") : "shared their paths"}.
              </p>
              {ok ? <ReliabilityLine r={report.reliability} /> : null}
            </div>
          ) : null}

          {report && !ok ? (
            <div className="space-y-4">
              <NotEnough>
                Fewer than five verified people match all of that yet, so there&apos;s nothing we can honestly show. Every number here needs at least five verified people behind it.
              </NotEnough>
              {widen.length ? (
                <div>
                  <p className="font-semibold">Widen the match:</p>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {widen.map((w) => (
                      <li key={w.label}>
                        <Link href={twinsHref(w.query)} className="seg inline-block no-underline">
                          {w.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {pseo ? (
                <CensusPanel title={`Meanwhile: where ${school!.name} ${CIP2[q.major!]} graduates work one year out`} note={`Industry-level, graduation cohort starting ${pseo.cohort}.`} items={pseo.items} source={pseo.source} />
              ) : null}
            </div>
          ) : null}

          {report && ok ? (
            <>
              <Section title="Where they were, one, three and five years out" tag="observed">
                <div className="grid gap-10 xl:grid-cols-1">
                  {report.horizons.map((h) => (
                    <div key={h.years} className="space-y-3">
                      <h3 className="font-sans text-base font-semibold">
                        {h.years} {h.years === 1 ? "year" : "years"} after graduating
                      </h3>
                      <Breakdown dist={h.roles} limit={limit} caption={`Roles ${h.years} years out`} head="Role" />
                    </div>
                  ))}
                </div>
              </Section>

              <Section title="Employers one year out" tag="observed" lede="Employers with fewer than 15 verified people are grouped by type, so no small firm can identify anyone.">
                <Breakdown dist={report.horizons[0].employers} limit={limit} head="Employer" />
              </Section>

              <Section title="Pay as they progressed" tag="self">
                <dl className="border-t-2 border-ink">
                  {report.horizons.map((h) => (
                    <Fact key={h.years} label={`Median pay band, ${h.years} ${h.years === 1 ? "year" : "years"} out`} value={h.pay.status === "ok" ? dash(h.pay.median) : "Not enough data"} />
                  ))}
                </dl>
                <p className="note">Total annual pay in bands, as people reported it. Medians use verified records only.</p>
              </Section>

              {report.ambition ? (
                <Section title={`Ambition vs outcome: ${report.ambition.track}`} tag="observed" lede="Everyone with your background who aimed for this, including the people it didn't work out for.">
                  <div className="grid gap-6 sm:grid-cols-2">
                    <RateFigure rate={report.ambition.offerRate} label={`Got an offer, of those who tried`} />
                    {report.ambition.targetFamily ? <RateFigure rate={report.ambition.reached} label={`Ever became ${/^[AEIOU]/i.test(report.ambition.targetFamily) ? "an" : "a"} ${report.ambition.targetFamily}, of those who aimed for it`} /> : null}
                  </div>
                  <p className="note">
                    <Tag kind="estimate" /> The likely range is a 90% interval: with this many people, the true share is very probably inside it.
                  </p>
                  <h3 className="pt-4 font-sans text-base font-semibold">How recruiting went</h3>
                  <Breakdown dist={report.ambition.outcomes} head="Outcome" />
                  <h3 className="pt-4 font-sans text-base font-semibold">How far the people without an offer got</h3>
                  <Breakdown dist={report.ambition.stagesOfNoOffer} head="Furthest stage" />
                  <h3 className="pt-4 font-sans text-base font-semibold">What they did instead</h3>
                  <Breakdown dist={report.ambition.afterNoOffer} limit={limit} />
                  <p>
                    <Link href={`/plan-b${q.trackId ? `?track=${q.trackId}` : ""}`} className="font-semibold text-accent-ink underline">
                      Open Plan B Radar for {report.ambition.track}
                    </Link>
                  </p>
                  {report.ambition.originalNow.status === "ok" ? (
                    <>
                      <h3 className="pt-4 font-sans text-base font-semibold">People who first set out for it, today</h3>
                      <Breakdown dist={report.ambition.originalNow} limit={limit} head="Today" />
                    </>
                  ) : null}
                  {report.ambition.referralEdge ? (
                    <div className="grid gap-6 sm:grid-cols-2">
                      <RateFigure small rate={report.ambition.referralEdge.withReferral} label="Reached an offer, with at least one referral" />
                      <RateFigure small rate={report.ambition.referralEdge.without} label="Reached an offer, with no referrals" />
                    </div>
                  ) : null}
                </Section>
              ) : null}

              <Section title="Common trajectories: first job to five years out" tag="observed">
                <Breakdown dist={report.trajectories} limit={limit} head="Path" />
              </Section>

              <Section title="Would they choose it again?" tag="self" lede="From periodic check-ins. People answer privately; only these totals are shown.">
                <Breakdown dist={report.satisfaction.again} head="Answer" />
                {report.satisfaction.jobScore.status === "ok" ? (
                  <dl className="border-t-2 border-ink">
                    <Fact label="Median satisfaction with their current job" value={`${report.satisfaction.jobScore.value} of 5`} />
                  </dl>
                ) : null}
                {report.satisfaction.regretTo.status === "ok" ? (
                  <>
                    <h3 className="pt-2 font-sans text-base font-semibold">If they could choose again, they&apos;d pick</h3>
                    <Breakdown dist={report.satisfaction.regretTo} limit={limit} head="Instead" />
                  </>
                ) : null}
              </Section>

              <Section title="Limits of this report">
                <ul className="list-disc space-y-1 pl-5 text-ink-2">
                  {report.limitations.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                  <li>Aheadways never shows a number backed by fewer than five verified people, and never shows anyone&apos;s individual path.</li>
                </ul>
              </Section>

              <Section title="Share or keep this report">
                <p className="max-w-[60ch] text-ink-2">The link holds only your search, never your identity. Anyone who opens it sees the same totals.</p>
                <div className="max-w-xl">
                  <CopyLink url={withVia(`${siteUrl()}${href}`, "twins")} label="Copy report link" />
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  {shareToken ? (
                    <Link href={withVia(`/share?d=${shareToken}`, "share")} className="btn">
                      Share as a card: “People like me end up in…”
                    </Link>
                  ) : null}
                  {signedIn ? <SaveLink kind="twins" title={`Career Twins${trackName ? `: ${trackName}` : ""}${school ? `, ${school.name}` : ""}`} path={href} /> : null}
                </div>
              </Section>
            </>
          ) : null}
        </div>
      </div>
      {ok ? <DecisionPrompt page="twins" /> : null}
    </div>
  );
}
