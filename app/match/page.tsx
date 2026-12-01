import Link from "next/link";
import { CensusPanel } from "@/components/CensusPanel";
import { Suppressed } from "@/components/Distribution";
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
    <li className="py-2">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium">
          {label} {sub ? <span className="font-normal text-muted">· {sub}</span> : null}
        </span>
        <span className="shrink-0 tabular-nums">
          {e.pct}% <span className="text-xs text-muted">({e.lo}–{e.hi}%)</span>
        </span>
      </div>
      <div className="relative mt-1 h-2 w-full rounded-full bg-rule/60" aria-hidden>
        <div className="absolute h-2 rounded-full bg-accent/25" style={{ left: `${e.lo}%`, width: `${Math.max(1, e.hi - e.lo)}%` }} />
        <div className="absolute h-2 w-1 rounded-full bg-accent" style={{ left: `calc(${e.pct}% - 2px)` }} />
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
      <h1 className="text-4xl font-semibold">People like you</h1>
      <p className="mt-2 text-muted">Enter your profile. We find the 50 most similar people who shared their paths and show what happened to them, with an honest range around each number.</p>
      <div className="mt-6">
        <MatchForm
          defaults={{ school: { id: school?.id ?? null, label: school?.name ?? "" }, major, gpa: gpa || "3.4-3.69", interests, year, track: track?.slug ?? "" }}
          tracks={tracks}
        />
      </div>

      {result?.status === "suppressed" ? (
        <div className="mt-8">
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
        <div className="mt-8 space-y-8">
          <p className="text-sm text-muted">
            Based on the 50 most similar profiles ({result.basis.replace("-", "–")} verified people; effective sample size {result.nEff}). Ranges are 80% intervals, shrunk toward the
            overall picture when data is thin.
          </p>
          {track && result.outcomes.length ? (
            <section>
              <h2 className="text-2xl font-semibold">How {track.name} recruiting went for people like you</h2>
              <ul className="mt-2 divide-y divide-rule/70">
                {result.outcomes.map((e) => (
                  <EstimateRow key={e.key} label={OUTCOME_LABELS[e.key as Outcome] ?? e.key} e={e} />
                ))}
              </ul>
            </section>
          ) : null}
          <section>
            <h2 className="text-2xl font-semibold">Where they ended up</h2>
            <ul className="mt-2 divide-y divide-rule/70">
              {(full ? result.destinations : result.destinations.slice(0, 3)).map((e) => (
                <EstimateRow key={e.key} label={roleNodeLabel(e.key)} sub={roleNodeSubLabel(e.key)} e={e} />
              ))}
            </ul>
            {!full && result.destinations.length > 3 ? (
              <p className="mt-3 rounded-lg bg-accent-soft p-3 text-sm">
                {result.destinations.length - 3} more outcomes hidden.{" "}
                <Link href="/submit" className="font-medium text-accent underline">Add your path to unlock the full breakdown</Link>.
              </p>
            ) : null}
          </section>
          {share ? (
            <p>
              <Link href={`/share?d=${share}`} className="inline-block rounded-md border border-accent px-4 py-2 text-sm font-medium text-accent no-underline">
                Share “People with my profile end up in…”
              </Link>
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
