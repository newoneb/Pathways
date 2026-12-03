// Recruiting dashboard (brief §3): your applications, networking and offers, benchmarked against people
// who went for the same goal. Private: only you see your rows; others only ever see totals.
import Link from "next/link";
import { currentCycle } from "@/lib/board";
import { BasicProfileForm } from "@/components/BasicProfileForm";
import { BAND_TEXT, Ref } from "@/components/Distribution";
import { PageHead } from "@/components/ExitsView";
import { Breakdown, DemoBanner, Fact, Section, Tag } from "@/components/Insight";
import { LoginForm } from "@/components/LoginForm";
import { TrackerBoard, type App } from "@/components/TrackerBoard";
import { loadCohort } from "@/lib/cohort";
import { getDb } from "@/lib/db";
import { latestProfile, savedLinksOf } from "@/lib/profile";
import { schoolTier, trackOptions } from "@/lib/queries";
import { currentUserId } from "@/lib/session";
import { benchmark, eventsFor, funnel, insights, listApps, listConversations } from "@/lib/tracker";

export const dynamic = "force-dynamic";
export const metadata = { title: "Recruiting tracker", description: "Track applications, interviews, networking and offers in one place, and see how your recruiting compares with people who went for the same goal." };

export default async function TrackerPage({ searchParams }: { searchParams: Promise<{ cycle?: string; error?: string }> }) {
  const userId = await currentUserId();
  // Applications are filed by the summer they are for, like the live board ("Summer 2028", D-056).
  const thisYear = currentCycle();
  if (!userId) {
    return (
      <div className="max-w-4xl">
        <PageHead title="Recruiting tracker">
          <p className="standfirst mt-4">Every application, interview, coffee chat and offer in one list, updated in one tap. Then see how your funnel compares with people at similar schools who went for the same thing, and where it narrows.</p>
        </PageHead>
        <div className="mt-10 grid gap-10 md:grid-cols-2">
          <ul className="space-y-3 text-ink-2">
            <li><strong className="text-ink">Private.</strong> Only you see your rows. Firms and dates are never shown to anyone else.</li>
            <li><strong className="text-ink">Honest benchmarks.</strong> Comparisons appear only when at least five people stand behind them.</li>
            <li><strong className="text-ink">Yours to delete.</strong> One click on your account page removes everything.</li>
          </ul>
          <div className="border-t-2 border-ink pt-4">
            <p className="mb-4 font-semibold">Sign in to start. No password: we email you a link.</p>
            <LoginForm />
          </div>
        </div>
      </div>
    );
  }
  const db = await getDb();
  const sp = await searchParams;
  const [profile, allApps, convs, tracks, events] = await Promise.all([latestProfile(db, userId), listApps(db, userId), listConversations(db, userId), trackOptions(db), eventsFor(db, userId)]);
  const cycles = [...new Set([thisYear, ...allApps.map((a) => a.cycleYear)])].sort((a, b) => b - a);
  const cycle = sp.cycle && /^\d{4}$/.test(sp.cycle) ? Number(sp.cycle) : thisYear;
  const apps = allApps.filter((a) => a.cycleYear === cycle);
  const f = funnel(apps, events, apps.map((a) => a.id));
  const trackCounts = new Map<number, number>();
  for (const a of apps) if (a.trackId) trackCounts.set(a.trackId, (trackCounts.get(a.trackId) ?? 0) + 1);
  const mainTrack = [...trackCounts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const cohort = await loadCohort(db);
  const bench = mainTrack ? benchmark(cohort, mainTrack, profile ? await schoolTier(db, profile.schoolId) : null) : null;
  const tips = bench ? insights(f, convs.length, bench) : [];
  const saved = await savedLinksOf(db, userId);
  const mainName = mainTrack ? tracks.find((x) => x.id === mainTrack)?.name : null;
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");

  return (
    <div>
      <PageHead title="Recruiting tracker">
        <p className="standfirst mt-4">Your summer {cycle} recruiting in one place. Only you can see this page. Find firms to track on the <Link href="/live" className="underline">live board</Link>.</p>
      </PageHead>
      <nav aria-label="Recruiting cycle" className="mt-6 flex flex-wrap gap-2">
        {cycles.map((y) => (
          <Link key={y} href={`/tracker?cycle=${y}`} aria-pressed={y === cycle} className="seg inline-block no-underline">
            Summer {y}
          </Link>
        ))}
      </nav>

      {!profile ? (
        <section className="mt-10 space-y-3">
          <h2 className="section-head">First, thirty seconds of background</h2>
          <p className="max-w-[65ch] text-ink-2">School, class, major and GPA band let us compare your recruiting with people like you, and let your data help them in return (only ever as totals).</p>
          {sp.error ? <p className="mb-4 border border-alert bg-alert-tint p-3 text-alert" role="alert">{sp.error.slice(0, 200)}</p> : null}
          <BasicProfileForm />
        </section>
      ) : null}

      <div className="mt-10 grid gap-x-14 gap-y-12 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          <TrackerBoard
            apps={apps.map((a) => ({ ...a, stage: a.stage as App["stage"], appliedOn: a.appliedOn, stageOn: a.stageOn }))}
            convs={convs.map((c) => ({ id: c.id, orgName: c.orgName, kind: c.kind, occurredOn: c.occurredOn, ledToReferral: c.ledToReferral }))}
            tracks={tracks.map((x) => ({ id: x.id, name: x.name, slug: x.slug }))}
            defaultTrack={mainTrack ? String(mainTrack) : ""}
            cycleYear={cycle}
            canRecordOffers={Boolean(profile)}
          />
        </div>
        <aside className="space-y-10">
          <section>
            <h2 className="border-t-2 border-ink pt-3 font-sans text-base font-semibold">Your funnel</h2>
            <dl>
              <Fact label="Applications" value={f.applied} />
              <Fact label="Reached a first round" value={f.firstRounds} note={f.applied ? `${pct(f.firstRounds, f.applied)} of applications` : undefined} />
              <Fact label="Final rounds" value={f.finals} />
              <Fact label="Offers" value={f.offers} note={f.finals ? `${pct(f.offers, f.finals)} of finals` : undefined} />
              <Fact label="With a referral" value={f.referrals} />
              <Fact label="Conversations logged" value={convs.length} />
            </dl>
          </section>

          {bench ? (
            <section className="space-y-3">
              <h2 className="flex flex-wrap items-baseline gap-2 border-t-2 border-ink pt-3 font-sans text-base font-semibold">
                Compared with others <Tag kind="observed" />
              </h2>
              <DemoBanner show={cohort.demo} />
              {bench.status === "ok" ? (
                <>
                  <p className="note">
                    {BAND_TEXT[bench.band]}<Ref n={1} /> {bench.scope} ({mainName}). Medians per person, rounded.
                  </p>
                  <dl>
                    <Fact label="Applications sent" value={bench.appsPerPerson} />
                    <Fact label="Reached a first round" value={`${bench.interviewRate}%`} />
                    {bench.finalToOffer !== null ? <Fact label="Finals that became offers" value={`${bench.finalToOffer}%`} /> : null}
                    {bench.conversationsPerApp !== null ? <Fact label="Conversations per application" value={bench.conversationsPerApp} /> : null}
                    <Fact label="Applications with a referral" value={`${bench.referralShare}%`} />
                  </dl>
                  {bench.referralInterview ? (
                    <p className="text-sm">
                      With a referral, {bench.referralInterview.with}% of applications reached a first round; without, {bench.referralInterview.without}%.
                    </p>
                  ) : null}
                  <h3 className="pt-2 text-sm font-semibold">When they applied</h3>
                  <Breakdown dist={bench.months} head="Month" otherLabel="Other months, combined" />
                </>
              ) : (
                <p className="empty">Not enough people have tracked {mainName} yet to compare fairly. Benchmarks appear at five.</p>
              )}
            </section>
          ) : null}

          {tips.length ? (
            <section className="space-y-3">
              <h2 className="border-t-2 border-ink pt-3 font-sans text-base font-semibold">Where your funnel narrows</h2>
              {tips.map((tip) => (
                <div key={tip.title} className="space-y-1">
                  <p className="font-semibold">
                    {tip.title} <Tag kind={tip.kind === "data" ? "observed" : "guide"} />
                  </p>
                  <p className="text-sm text-ink-2">{tip.body}</p>
                </div>
              ))}
            </section>
          ) : null}

          <section className="space-y-2">
            <h2 className="border-t-2 border-ink pt-3 font-sans text-base font-semibold">More for you</h2>
            <ul className="space-y-1">
              <li><Link className="text-accent-ink underline" href="/wrapped">Make your Recruiting Wrapped</Link></li>
              <li><Link className="text-accent-ink underline" href="/checkin">Two-minute satisfaction check-in</Link></li>
              <li><Link className="text-accent-ink underline" href={mainTrack ? `/plan-b?track=${mainTrack}` : "/plan-b"}>Plan B Radar</Link></li>
              <li><Link className="text-accent-ink underline" href="/account">Your account and path</Link></li>
            </ul>
            {saved.length ? (
              <>
                <h3 className="pt-3 text-sm font-semibold">Saved</h3>
                <ul className="space-y-1 text-sm">
                  {saved.map((s) => (
                    <li key={s.id}><Link className="underline" href={s.path}>{s.title}</Link></li>
                  ))}
                </ul>
              </>
            ) : null}
          </section>
        </aside>
      </div>
    </div>
  );
}
