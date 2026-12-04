// Plan B Radar (brief §4): alternatives ranked from what happened to people like you. Observed numbers and
// AI-written explanations are labeled separately. The per-track Plan B pages stay below for search engines.
import { DecisionPrompt } from "@/components/DecisionPrompt";
import Link from "next/link";
import { PageHead } from "@/components/ExitsView";
import { Ref } from "@/components/Distribution";
import { Breakdown, DemoBanner, NotEnough, RateFigure, Section, Tag } from "@/components/Insight";
import { RadarForm } from "@/components/RadarForm";
import { aiConfigured, planBSuggestions } from "@/lib/ai";
import { loadCohort } from "@/lib/cohort";
import { getDb } from "@/lib/db";
import { countEvent } from "@/lib/events";
import { planBTracks, schoolById, schoolTier, trackOptions } from "@/lib/queries";
import { radar } from "@/lib/radar";
import { GPA_BANDS, INTERESTS, TIER_LABELS } from "@/lib/taxonomy";

export const dynamic = "force-dynamic";
export const metadata = { title: "Plan B Radar: real alternatives when Plan A doesn't work out", description: "Didn't get the offer? See where people with your background went instead, which alternatives fit you, how they recruit, and where they lead." };

type SP = { track?: string; outcome?: string; gpa?: string; school?: string; interests?: string };

export default async function PlanBRadar({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const db = await getDb();
  const [tracks, published] = await Promise.all([trackOptions(db), planBTracks(db)]);
  const trackId = sp.track && /^\d+$/.test(sp.track) ? Number(sp.track) : null;
  const gpa = sp.gpa && (GPA_BANDS as readonly string[]).includes(sp.gpa) ? sp.gpa : "3.4-3.69";
  const outcome = (["no_offer", "unsure", "offer_declined"].includes(sp.outcome ?? "") ? sp.outcome : "no_offer") as "no_offer" | "unsure" | "offer_declined";
  const interests = (sp.interests ?? "").split(",").filter((i) => (INTERESTS as readonly string[]).includes(i)).slice(0, 5);
  const schoolId = sp.school && /^\d+$/.test(sp.school) ? Number(sp.school) : null;
  const school = schoolId ? await schoolById(db, schoolId) : null;
  const tier = await schoolTier(db, schoolId);
  const ran = Boolean(trackId && tracks.some((t) => t.id === trackId));
  const cohort = await loadCohort(db);
  const result = ran ? radar(cohort, { trackId: trackId!, outcome: outcome === "unsure" ? "any" : outcome, gpaBand: gpa, schoolTier: tier, interests }) : null;
  if (ran) await countEvent(db, "radar_run");
  const ai = result && result.alternatives.length
    ? await planBSuggestions(db, { target: result.goal, outcome: { no_offer: "no offer", unsure: "still recruiting", offer_declined: "has an offer, wants options" }[outcome], gpaBand: gpa, tier: tier ? TIER_LABELS[tier] ?? "unspecified" : "unspecified", interests, alternatives: result.alternatives.map((a) => a.name) })
    : null;
  const aiFor = (name: string) => ai?.alternatives.find((a) => a.track === name) ?? null;

  return (
    <div>
      <PageHead title="Plan B Radar">
        <p className="standfirst mt-4">Didn&apos;t get it, or want a backup? See where people with your background went instead, which alternatives fit what you enjoy, how they recruit, and where they lead.</p>
      </PageHead>
      <div className="mt-10 grid gap-x-14 gap-y-12 lg:grid-cols-[21rem_minmax(0,1fr)]">
        <div className={result ? "order-last lg:order-none" : undefined}>
          <RadarForm tracks={tracks.map((t) => ({ id: t.id, name: t.name, slug: t.slug }))} d={{ track: trackId ? String(trackId) : "", outcome, gpa, school: { id: school?.id ?? null, label: school?.name ?? "" }, interests }} />
        </div>
        <div className="min-w-0 space-y-12">
          {!result ? <div className="empty">Choose what you went for and press &ldquo;Show my Plan B options&rdquo;.</div> : null}
          {result ? <DemoBanner show={result.demo} /> : null}
          {result ? (
            <>
              <Section title={`Where people like you went after ${result.goal}`} tag="observed" lede="Same goal, similar GPA and school group, and the same result.">
                <Breakdown dist={result.wentInstead} head="Went to" />
              </Section>

              {result.alternatives.length === 0 ? (
                <NotEnough>Not enough verified paths yet to rank alternatives for {result.goal}. Each one needs at least five verified people behind it.</NotEnough>
              ) : null}

              {result.alternatives.map((a, i) => {
                const s = aiFor(a.name);
                return (
                  <Section key={a.trackId} title={`${i + 1}. ${a.name}`}>
                    <div className="space-y-2">
                      <p className="font-semibold">Why it may fit</p>
                      <ul className="list-disc space-y-1 pl-5">
                        {a.pivotRate.status === "ok" && a.pivotRate.pct > 0 ? (
                          <li>
                            {a.pivotRate.pct}% of people like you who didn&apos;t get {result.goal} later moved into {a.target} roles <Tag kind="observed" />
                          </li>
                        ) : null}
                        {a.interestOverlap.length ? (
                          <li>
                            People in it often share your interest in {a.interestOverlap.join(", ")} <Tag kind="observed" />
                          </li>
                        ) : null}
                      </ul>
                      {s ? (
                        <p className="border-l-2 border-[#d9cbe8] pl-3">
                          {s.why} <Tag kind="ai" />
                        </p>
                      ) : null}
                    </div>
                    <div className="grid gap-6 sm:grid-cols-2">
                      <RateFigure small rate={a.offerRate} label={`Got an offer, of people with a similar GPA who tried ${a.name}`} />
                      <div className="border-t border-rule pt-3">
                        <p className="text-sm text-ink-2">Typical timing</p>
                        <p className="mt-1 font-display text-2xl font-semibold">{a.yearsBeforeGrad !== null ? (a.yearsBeforeGrad <= 0 ? "After graduating" : `${a.yearsBeforeGrad} ${a.yearsBeforeGrad === 1 ? "year" : "years"} before graduating`) : "Not enough data"}</p>
                        <p className="note mt-1">Median recruiting year relative to graduation<Ref n={1} /></p>
                      </div>
                    </div>
                    {s && (s.requirements.length || s.skills.length) ? (
                      <div className="grid gap-6 sm:grid-cols-2">
                        {s.requirements.length ? (
                          <div>
                            <p className="font-semibold">What it usually takes <Tag kind="ai" /></p>
                            <ul className="mt-1 list-disc space-y-1 pl-5 text-ink-2">{s.requirements.map((r) => <li key={r}>{r}</li>)}</ul>
                          </div>
                        ) : null}
                        {s.skills.length ? (
                          <div>
                            <p className="font-semibold">Skills that transfer <Tag kind="ai" /></p>
                            <ul className="mt-1 list-disc space-y-1 pl-5 text-ink-2">{s.skills.map((r) => <li key={r}>{r}</li>)}</ul>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                    <div className="grid gap-8 xl:grid-cols-2">
                      <div className="space-y-2">
                        <p className="font-semibold">Where people do it <Tag kind="observed" /></p>
                        <Breakdown dist={a.employers} limit={4} head="Employer" />
                      </div>
                      <div className="space-y-2">
                        <p className="font-semibold">Where it leads next <Tag kind="observed" /></p>
                        <Breakdown dist={a.later} limit={4} head="Next role" />
                      </div>
                    </div>
                    {a.months.status === "ok" ? (
                      <div className="space-y-2">
                        <p className="font-semibold">When people applied <Tag kind="observed" /></p>
                        <Breakdown dist={a.months} limit={4} head="Month" otherLabel="Other months, combined" />
                      </div>
                    ) : null}
                    <p className="flex flex-wrap gap-4 text-sm">
                      <Link className="text-accent-ink underline" href={`/how-to-become/${a.slug}`}>How people got into {a.name}</Link>
                    </p>
                  </Section>
                );
              })}

              <Section title="About these suggestions">
                <ul className="list-disc space-y-1 pl-5 text-sm text-ink-2">
                  <li>Ranking uses observed data only: how often people like you moved into each path (two-thirds of the score) and how well it matches your interests (one-third).</li>
                  <li>
                    {aiConfigured()
                      ? `Text marked "AI suggestion" is written by an AI model (${ai?.model ?? "configured model"}) from coarse inputs only: your goal, result, GPA band, school group and interests. No email, name or school name is sent. It can be wrong; the numbers never come from it.`
                      : "AI-written explanations aren't switched on for this site yet, so only observed data is shown."}
                  </li>
                  <li>Live job openings aren&apos;t shown: there&apos;s no reliable source we can use without scraping sites that forbid it.</li>
                  <li>Every observed number needs at least five verified people; based on {result.missed >= 5 ? "verified paths" : "too few paths"} from people like you<Ref n={1} />.</li>
                </ul>
              </Section>
            </>
          ) : null}

          <Section title="Plan B pages by goal" lede="Where people went after no offer, for every goal with five or more verified no-offer paths.">
            {published.length ? (
              <ul className="grid gap-x-8 sm:grid-cols-2">
                {published.map((t) => (
                  <li key={t.slug} className="border-b border-rule">
                    <Link href={`/plan-b/${t.slug}`} className="flex min-h-12 items-center font-display text-lg font-semibold no-underline hover:text-accent-ink hover:underline">
                      Didn&apos;t get {t.name}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty">No goal has five verified no-offer paths yet.</p>
            )}
          </Section>
        </div>
      </div>
      {ran ? <DecisionPrompt page="radar" /> : null}
    </div>
  );
}
