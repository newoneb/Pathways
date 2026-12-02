import Link from "next/link";
import { CensusPanel } from "@/components/CensusPanel";
import { Ref, Suppressed } from "@/components/Distribution";
import { PageHead } from "@/components/ExitsView";
import { MatchForm } from "@/components/MatchForm";
import { pseoIndustriesForSchool } from "@/lib/census";
import { getDb } from "@/lib/db";
import { countEvent } from "@/lib/events";
import { runMatch, type Estimate } from "@/lib/match";
import { roleNodeLabel, roleNodeSubLabel } from "@/lib/nodes";
import { schoolById, schoolTier, trackOptions } from "@/lib/queries";
import { hasFullAccess } from "@/lib/session";
import { encodeShare } from "@/lib/share";
import { CIP2, GPA_BANDS, INTERESTS, OUTCOME_LABELS, type Outcome } from "@/lib/taxonomy";

export const dynamic = "force-dynamic";
export const metadata = { title: "People like you: real outcomes with honest odds" };

type SP = { school?: string; major?: string; gpa?: string; interests?: string; year?: string; track?: string };

function EstimateRow({ label, sub, e }: { label: string; sub?: string; e: Estimate }) {
  return (
    <li className="border-b border-rule py-3">
      <div className="flex items-baseline justify-between gap-4">
        <span className="font-medium">
          {label} {sub ? <span className="font-normal text-ink-2">{sub}</span> : null}
        </span>
        <span className="tabular shrink-0 text-right">
          <span className="font-semibold">{e.pct}%</span>{" "}
          <span className="text-sm text-ink-2">
            {e.lo}–{e.hi}%
          </span>
        </span>
      </div>
      <div className="relative mt-2 h-2 w-full bg-[#e9eae4]" aria-hidden>
        <div className="absolute inset-y-0 bg-accent/30" style={{ left: `${e.lo}%`, width: `${Math.max(1, e.hi - e.lo)}%` }} />
        <div className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: `calc(${e.pct}% - 1px)` }} />
      </div>
    </li>
  );
}

export default async function MatchPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const db = await getDb();
  const tracks = await trackOptions(db);
  const schoolId = sp.school && /^\d+$/.test(sp.school) ? Number(sp.school) : null;
  const school = schoolId ? await schoolById(db, schoolId) : null;
  const major = sp.major && CIP2[sp.major] ? sp.major : "45";
  const gpa = sp.gpa && (GPA_BANDS as readonly string[]).includes(sp.gpa) ? sp.gpa : "";
  const interests = (sp.interests ?? "").split(",").filter((i) => (INTERESTS as readonly string[]).includes(i)).slice(0, 5);
  const year = sp.year && /^\d{4}$/.test(sp.year) ? Number(sp.year) : new Date().getUTCFullYear() + 1;
  const track = tracks.find((t) => t.slug === sp.track) ?? null;
  const ran = Boolean(gpa);

  const result = ran ? await runMatch(db, { schoolTier: await schoolTier(db, schoolId), majorCip2: major, gpaBand: gpa, interests, gradYear: year, trackId: track?.id ?? null }) : null;
  if (ran) await countEvent(db, "match_run");
  const full = await hasFullAccess();
  const pseo = result?.status === "suppressed" && school?.opeid ? await pseoIndustriesForSchool(db, school.opeid, major) : null;
  const share =
    result?.status === "ok" && result.destinations.length
      ? encodeShare(result.destinations.slice(0, 3).map((d) => ({ label: roleNodeLabel(d.key), pct: d.pct })))
      : null;

  return (
    <div>
      <PageHead title="People like you">
        <p className="standfirst mt-4">
          Enter your profile. Exits finds the 50 most similar people who shared their paths and shows what happened to them, with an honest range around each number.
        </p>
      </PageHead>
      <div className="mt-10 grid gap-x-14 gap-y-12 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div>
          <MatchForm
            defaults={{ school: { id: school?.id ?? null, label: school?.name ?? "" }, major, gpa: gpa || "3.4-3.69", interests, year, track: track?.slug ?? "" }}
            tracks={tracks}
          />
        </div>

        <div className="min-w-0">
          {!result ? (
            <div className="empty">Fill in your profile and press “Show outcomes”. Nothing you enter here is stored.</div>
          ) : null}

          {result?.status === "suppressed" ? (
            <div>
              <Suppressed message={`${result.message} (Too few similar verified paths to give honest odds.)`} />
              {pseo ? (
                <CensusPanel
                  title={`Meanwhile: where ${school!.name} ${CIP2[major]} graduates work one year out`}
                  note={`Industry-level, graduation cohort starting ${pseo.cohort}.`}
                  items={pseo.items}
                  source={pseo.source}
                />
              ) : null}
            </div>
          ) : null}

          {result?.status === "ok" ? (
            <div className="space-y-12">
              {track && result.outcomes.length ? (
                <section>
                  <h2 className="section-head">How {track.name} recruiting went for people like you</h2>
                  <ul className="mt-2">
                    {result.outcomes.map((e) => (
                      <EstimateRow key={e.key} label={OUTCOME_LABELS[e.key as Outcome] ?? e.key} e={e} />
                    ))}
                  </ul>
                </section>
              ) : null}
              <section>
                <h2 className="section-head">Where they ended up</h2>
                <ul className="mt-2">
                  {(full ? result.destinations : result.destinations.slice(0, 3)).map((e) => (
                    <EstimateRow key={e.key} label={roleNodeLabel(e.key)} sub={roleNodeSubLabel(e.key)} e={e} />
                  ))}
                </ul>
                {!full && result.destinations.length > 3 ? (
                  <p className="lock mt-4">
                    {result.destinations.length - 3} more outcomes hidden.{" "}
                    <Link href="/submit" className="font-semibold text-accent-ink underline">
                      Add your path to unlock the full breakdown
                    </Link>
                    .
                  </p>
                ) : null}
              </section>
              <p className="note">
                Based on the 50 most similar profiles ({result.basis.replace("-", "–")} verified people
                <Ref n={1} />; effective sample size {result.nEff}). Ranges are 80% intervals, pulled toward the overall picture when data is thin. The line marks
                the estimate.
              </p>
              {share ? (
                <p>
                  <Link href={`/share?d=${share}`} className="btn">
                    Share “People with my profile end up in…”
                  </Link>
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
