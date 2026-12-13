// Campus Recruiting Census body, shared by the school page and its class pages (brief §7).
import Link from "next/link";
import { CensusPanel } from "./CensusPanel";
import { CopyLink } from "./CopyLink";
import { BAND_TEXT, Ref } from "./Distribution";
import { FieldBreakdownTable, FieldDrill, PeopleFilterForm } from "./FieldBreakdown";
import { Breakdown, DemoBanner, Fact, NotEnough, RateFigure, ReliabilityLine, Section } from "./Insight";
import type { CampusReport } from "@/lib/campus";
import { exploreHref, isFiltered, type PeopleFilter } from "@/lib/explore";

const dash = (v: string) => v.replace(/(\d)-(\d)/g, "$1–$2");

export function CampusView({
  report, schoolName, schoolSlug, classYear, invite, full, pseo, club = false, explore,
}: {
  report: CampusReport; schoolName: string; schoolSlug: string; classYear: number | null; invite: string; full: boolean;
  pseo: { items: { label: string; pct: number }[]; source: string; cohort: string } | null;
  club?: boolean; // a club's placements page (D-058): same tables, club wording, no class pages
  explore?: { filter: PeopleFilter; majors: { value: string; label: string }[]; aims: { value: string; label: string }[]; path: string }; // "people like me" (D-076)
}) {
  const fieldHref = explore && full ? (k: string) => exploreHref(explore.path, explore.filter, k) : undefined;
  const limit = full ? undefined : 3;
  const ok = report.reliability.status === "ok";
  const who = classYear ? `the class of ${classYear}` : schoolName;
  const p = report.participation;
  return (
    <div className="mt-10 grid gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="min-w-0 space-y-12">
        <DemoBanner show={report.demo} />
        {!ok ? (
          <NotEnough cta={`Add your path for ${schoolName}`} href={invite.replace(/^https?:\/\/[^/]+/, "")}>
            {club ? <>Fewer than five members of {schoolName} have added their paths so far, so there&apos;s nothing we can show without risking someone being identified. Share the invite link with the club: each path brings the page closer.</> : <>Fewer than five verified students from {who} have mapped their paths so far, so there&apos;s nothing we can show without risking someone being identified. Each path added brings the census closer.</>}
          </NotEnough>
        ) : (
          <>
            <ReliabilityLine r={report.reliability} what="students and alumni" />
            <Section title="What students go for" tag="observed" lede="Everything people tried for or aimed at, counted once per person.">
              <Breakdown dist={report.pursued} limit={limit} head="Goal" />
            </Section>

            {report.byTrack.length ? (
              <Section title="How recruiting went, by goal" tag="observed">
                <div className="grid gap-6 sm:grid-cols-2">
                  {report.byTrack.map((t) => (
                    <div key={t.trackId}>
                      <RateFigure small rate={t.offerRate} label={`${t.track}: got an offer, of those who tried`} />
                      <Link href={`/plan-b/${t.slug}`} className="note">
                        Where the rest went
                      </Link>
                    </div>
                  ))}
                </div>
              </Section>
            ) : null}

            <Section title="First jobs" tag="observed" lede="The field of each first job after graduating, with the employers and roles inside it, and how it went. Open a field to see where people went after it.">
              {explore ? (
                <PeopleFilterForm
                  filter={explore.filter}
                  majors={explore.majors}
                  aims={explore.aims}
                  showTier={false}
                  clearHref={explore.path}
                  note={isFiltered(explore.filter) ? "Filters apply to the whole page." : undefined}
                />
              ) : null}
              <FieldBreakdownTable data={report.firstJobs} limit={limit} caption={`First jobs of ${who}, by field`} fieldHref={fieldHref} />
              {report.firstJobsDrill && explore && full ? (
                <FieldDrill drill={report.firstJobsDrill} backHref={exploreHref(explore.path, explore.filter)} context={`as a first job, ${who}`} />
              ) : null}
            </Section>

            {report.ambitions.length ? (
              <Section title="Original ambitions vs where people got" tag="estimate" lede="Of the people who told us what they first aimed for in college, the share who ever reached it.">
                <div className="grid gap-6 sm:grid-cols-2">
                  {report.ambitions.map((a) => (
                    <RateFigure small key={a.track} rate={a.rate} label={`Aimed for ${a.track}`} />
                  ))}
                </div>
              </Section>
            ) : null}

            {report.byTrack.some((t) => t.insteadFields.status === "ok") ? (
              <Section title="Plan B: where people went when it didn't work out" tag="observed">
                {report.byTrack
                  .filter((t) => t.insteadFields.status === "ok")
                  .map((t) => (
                    <div key={t.trackId} className="space-y-2">
                      <h3 className="font-sans text-base font-semibold">After no {t.track} offer</h3>
                      <FieldBreakdownTable data={t.insteadFields} limit={limit} caption={`Where people from ${who} went after no ${t.track} offer`} goalLabel={t.track} />
                      {!club && t.slug ? (
                        <Link href={`/reports/${schoolSlug}/${t.slug}`} className="inline-block text-sm font-semibold text-accent-ink underline">
                          Share this as a report card
                        </Link>
                      ) : null}
                    </div>
                  ))}
              </Section>
            ) : null}

            <Section title="When students applied" tag="observed" lede="From recruiting trackers, by month. Exact dates are never shown.">
              <Breakdown dist={report.timeline} head="Month" otherLabel="Other months, combined" />
            </Section>

            <Section title="Starting pay" tag="self">
              {report.pay.status === "ok" ? (
                <dl className="border-t-2 border-ink">
                  <Fact label="Median first-job pay band" value={dash(report.pay.median)} />
                  <Fact label="Middle half of reported pay" value={report.pay.low === report.pay.high ? dash(report.pay.low) : `${dash(report.pay.low)} to ${dash(report.pay.high)}`} note={`${BAND_TEXT[report.pay.band]} reported pay`} />
                </dl>
              ) : (
                <p className="empty">Not enough verified pay reports yet.</p>
              )}
            </Section>

            {report.trends.some((t) => t.dist.status === "ok") ? (
              <Section title="How it has changed" tag="observed" lede="First employers by industry, for earlier and recent classes.">
                <div className="grid gap-8 xl:grid-cols-2">
                  {report.trends.map((t) => (
                    <div key={t.label} className="space-y-2">
                      <h3 className="font-sans text-base font-semibold">{t.label}</h3>
                      <Breakdown dist={t.dist} head="Industry" />
                    </div>
                  ))}
                </div>
              </Section>
            ) : null}
          </>
        )}
        {pseo ? <CensusPanel title={`Where ${schoolName} graduates work one year out, by industry`} note={`Graduation cohort starting ${pseo.cohort}, all majors.`} items={pseo.items} source={pseo.source} /> : null}
      </div>

      <aside className="space-y-10">
        <section>
          <h2 className="border-t-2 border-ink pt-3 font-sans text-base font-semibold">Coverage</h2>
          <dl>
            <Fact label="Verified paths" value={ok ? BAND_TEXT[report.reliability.band!].replace(" people", "") : "Under 5"} />
            {p.viaInvites ? <Fact label="Added through invite links" value={p.viaInvites >= 50 ? "50+" : p.viaInvites >= 20 ? "20–49" : p.viaInvites >= 10 ? "10–19" : "5–9"} /> : null}
          </dl>
          {p.nextMilestone ? (
            <div className="mt-4 space-y-2">
              <p className="text-sm">
                Next milestone: <strong>{p.nextMilestone} verified paths</strong>
              </p>
              <div className="meter" role="img" aria-label={`${p.progress}% of the way to the next milestone`}>
                <span style={{ width: `${Math.max(3, p.progress)}%` }} />
              </div>
              <p className="note">
                At {p.nextMilestone}, more of these tables can be shown in full: every row needs five verified people behind it
                <Ref n={1} />.
              </p>
            </div>
          ) : null}
        </section>
        <section>
          <h2 className="border-t-2 border-ink pt-3 font-sans text-base font-semibold">{club ? "Invite members" : "Invite your classmates"}</h2>
          <p className="mt-2 text-ink-2">{club ? <>Members who join through this link and add their paths count toward this page. Nobody sees who joined.</> : <>Paths added through this link count toward {schoolName}&apos;s census. The more people add theirs, the more of these numbers can be shown.</>}</p>
          <div className="mt-3">
            <CopyLink url={invite} />
          </div>
        </section>
        {!club && !classYear && p.classes.length ? (
          <section>
            <h2 className="border-t-2 border-ink pt-3 font-sans text-base font-semibold">Class pages</h2>
            <ul className="mt-2 flex flex-wrap gap-2">
              {p.classes.map((y) => (
                <li key={y}>
                  <Link className="seg inline-block no-underline" href={`/schools/${schoolSlug}/${y}`}>
                    Class of {y}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {classYear ? (
          <p>
            <Link href={`/schools/${schoolSlug}`} className="font-semibold text-accent-ink underline">
              All of {schoolName}
            </Link>
          </p>
        ) : null}
      </aside>
    </div>
  );
}
