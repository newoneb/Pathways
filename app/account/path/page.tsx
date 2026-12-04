// Your path (brief §9, D-053): see everything you've added, fix mistakes, remove things, and add what's new.
import Link from "next/link";
import { ClubPicker } from "@/components/ClubPicker";
import { PageHead } from "@/components/ExitsView";
import { MajorInput } from "@/components/FreeFields";
import { SchoolField } from "@/components/SchoolField";
import { SubmitForm } from "@/components/SubmitForm";
import { clubsOf } from "@/lib/clubs";
import { getDb } from "@/lib/db";
import { ownPath } from "@/lib/path-edit";
import { cityOptions, trackOptions } from "@/lib/queries";
import { currentUserId } from "@/lib/session";
import { DEGREE_LEVELS, GPA_BANDS, GPA_LABELS, OFFER_DECISION_LABELS, OFFER_DECISIONS, OUTCOME_LABELS, OUTCOMES, STAGE_LABELS, STAGES, type GpaBand } from "@/lib/taxonomy";
import { addClubAction, attemptAction, basicsAction, jobAction, offerAction, removeAction, removeClubAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your path", robots: { index: false } };

const small = "field !min-h-9 !py-1.5 text-sm";
const yearBox = `${small} w-24 tabular`;
const DEGREE_TEXT: Record<string, string> = { associate: "Associate", bachelors: "Bachelor's", masters: "Master's", professional: "Professional (JD, MD, MBA…)", doctoral: "Doctorate" };

function Remove({ kind }: { kind: string }) {
  return (
    <>
      <input type="hidden" name="kind" value={kind} />
      <button formAction={removeAction} className="btn-quiet !min-h-9 text-sm text-alert">
        Remove
      </button>
    </>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="mt-2 border-b border-rule py-3 text-sm text-ink-2">{children}</p>;
}

export default async function YourPathPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { saved, error } = await searchParams;
  const userId = await currentUserId();
  const db = await getDb();
  const path = userId ? await ownPath(db, userId) : null;
  if (!userId || !path) {
    return (
      <div className="max-w-xl">
        <PageHead title="Your path" />
        <p className="mt-6">
          {userId ? (
            <Link href="/submit" className="font-semibold text-accent-ink underline">Add your path first</Link>
          ) : (
            <Link href="/login" className="font-semibold text-accent-ink underline">Sign in</Link>
          )}
        </p>
      </div>
    );
  }
  const [tracks, clubs] = await Promise.all([trackOptions(db), clubsOf(db, userId)]);
  const p = path.profile;
  const year = new Date().getFullYear();
  return (
    <div className="max-w-3xl">
      <PageHead title="Your path">
        <p className="standfirst mt-4">Fix anything that&apos;s wrong, remove what shouldn&apos;t be there, and add what&apos;s new. Only you see this page; the public numbers update within the hour.</p>
      </PageHead>

      {saved ? <p className="lock mt-6" role="status">Saved.</p> : null}
      {error ? <p className="mt-6 border border-alert bg-alert-tint p-3 text-alert" role="alert">{error}</p> : null}

      <section id="basics" className="mt-10 scroll-mt-24">
        <h2 className="section-head">About you</h2>
        <form action={basicsAction} className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <SchoolField initial={{ id: p.schoolId, label: p.school ?? "" }} />
          </div>
          <label className="block"><span className="label">Graduation year</span><input name="gradYear" type="number" defaultValue={p.gradYear} min={1960} max={year + 6} className="field tabular" required /></label>
          <label className="block"><span className="label">Degree</span><select name="degreeLevel" defaultValue={p.degreeLevel} className="field">{DEGREE_LEVELS.map((d) => <option key={d} value={d}>{DEGREE_TEXT[d] ?? d}</option>)}</select></label>
          <MajorInput name="major" value={p.majorCip2} />
          <label className="block"><span className="label">GPA band</span><select name="gpa" defaultValue={p.gpaBand ?? ""} className="field" required>{p.gpaBand ? null : <option value="">Pick one</option>}{GPA_BANDS.map((g) => <option key={g} value={g}>{GPA_LABELS[g as GpaBand]}</option>)}</select></label>
          <div className="sm:col-span-2"><button className="btn">Save</button></div>
        </form>
      </section>

      <section id="jobs" className="mt-12 scroll-mt-24">
        <h2 className="section-head">Jobs</h2>
        <p className="note mt-1">Wrong employer or title? Remove the job and add it again below.</p>
        <ul className="mt-2">
          {path.positions.map((j) => (
            <li key={j.id} className="border-b border-rule py-3" data-testid="path-job">
              <form action={jobAction} className="flex flex-wrap items-end gap-x-3 gap-y-2">
                <input type="hidden" name="id" value={j.id} />
                <div className="w-full">
                  <p className="font-medium">{j.role}</p>
                  <p className="text-sm text-ink-2">{j.org}{j.pending ? " · being matched to our list" : ""}</p>
                </div>
                <label className="block"><span className="label">Started</span><input name="start" type="number" defaultValue={j.start} min={1960} max={year + 2} className={yearBox} required aria-label={`Start year, ${j.role} at ${j.org}`} /></label>
                <label className="block"><span className="label">Ended</span><input name="end" type="number" defaultValue={j.end ?? ""} min={1960} max={year + 2} placeholder="Now" className={yearBox} aria-label={`End year, ${j.role} at ${j.org}`} /></label>
                <button className="btn !min-h-9 !py-1.5 text-sm">Save</button>
                <Remove kind="position" />
              </form>
            </li>
          ))}
        </ul>
        {path.positions.length ? null : <Empty>No jobs yet.</Empty>}
      </section>

      <section id="attempts" className="mt-12 scroll-mt-24">
        <h2 className="section-head">Recruiting attempts</h2>
        <ul className="mt-2">
          {path.attempts.map((a) => (
            <li key={a.id} className="border-b border-rule py-3" data-testid="path-attempt">
              <form action={attemptAction} className="flex flex-wrap items-end gap-x-3 gap-y-2">
                <input type="hidden" name="id" value={a.id} />
                <p className="w-full font-medium">{a.track}</p>
                <label className="block"><span className="label">Year</span><input name="cycle" type="number" defaultValue={a.cycle} min={1960} max={year + 1} className={yearBox} required aria-label={`Recruiting year, ${a.track}`} /></label>
                <label className="block"><span className="label">How far you got</span><select name="stage" defaultValue={a.stage} className={small} aria-label={`How far you got, ${a.track}`}>{STAGES.map((s) => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}</select></label>
                <label className="block"><span className="label">Result</span><select name="outcome" defaultValue={a.outcome} className={small} aria-label={`Result, ${a.track}`}>{OUTCOMES.map((o) => <option key={o} value={o}>{OUTCOME_LABELS[o]}</option>)}</select></label>
                <button className="btn !min-h-9 !py-1.5 text-sm">Save</button>
                <Remove kind="attempt" />
              </form>
            </li>
          ))}
        </ul>
        {path.attempts.length ? null : <Empty>No recruiting attempts yet. The ones that didn&apos;t work out are the most useful to others.</Empty>}
      </section>

      <section id="offers" className="mt-12 scroll-mt-24">
        <h2 className="section-head">Offers</h2>
        <ul className="mt-2">
          {path.offers.map((o) => (
            <li key={o.id} className="border-b border-rule py-3">
              <form action={offerAction} className="flex flex-wrap items-end gap-x-3 gap-y-2">
                <input type="hidden" name="id" value={o.id} />
                <p className="w-full font-medium">{o.org} <span className="font-normal text-ink-2">· {o.cycle}</span></p>
                <label className="block"><span className="label">Decision</span><select name="decision" defaultValue={o.decision} className={small} aria-label={`Decision, ${o.org}`}>{OFFER_DECISIONS.map((d) => <option key={d} value={d}>{OFFER_DECISION_LABELS[d]}</option>)}</select></label>
                <button className="btn !min-h-9 !py-1.5 text-sm">Save</button>
                <Remove kind="offer" />
              </form>
            </li>
          ))}
        </ul>
        {path.offers.length ? null : <Empty>No offers recorded.</Empty>}
      </section>

      <section id="clubs" className="mt-12 scroll-mt-24">
        <h2 className="section-head">Clubs</h2>
        <p className="note mt-1">Each club&apos;s page shows where its members interned and started, with the same five-person rule as everything else. Nobody sees who&apos;s a member.</p>
        <ul className="mt-2">
          {clubs.map((c) => (
            <li key={c.id} className="border-b border-rule py-3" data-testid="path-club">
              <form action={removeClubAction} className="flex flex-wrap items-center gap-3">
                <input type="hidden" name="club" value={c.id} />
                <p className="min-w-0 flex-1">
                  <Link href={`/clubs/${c.slug}`} className="font-medium no-underline hover:underline">{c.name}</Link>
                  {c.school ? <span className="text-sm text-ink-2"> · {c.school}</span> : null}
                </p>
                <button className="btn-quiet !min-h-9 text-sm text-alert" aria-label={`Remove ${c.name}`}>Remove</button>
              </form>
            </li>
          ))}
        </ul>
        {clubs.length ? null : <Empty>No clubs yet: student groups, funds, journals, teams, fraternities and sororities all count.</Empty>}
        <div className="mt-4">
          <ClubPicker action={addClubAction} schoolId={p.schoolId} schoolName={p.school} />
        </div>
      </section>

      {path.intents.length ? (
        <section id="aims" className="mt-12 scroll-mt-24">
          <h2 className="section-head">What you aimed for</h2>
          <ul className="mt-2">
            {path.intents.map((i) => (
              <li key={i.id} className="border-b border-rule py-3">
                <form action={removeAction} className="flex flex-wrap items-center gap-3">
                  <input type="hidden" name="id" value={i.id} />
                  <p className="flex-1">{i.kind === "original" ? "When you started college: " : "Now: "}<span className="font-medium">{i.track}</span></p>
                  <Remove kind="intention" />
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section id="add" className="mt-14 scroll-mt-24">
        <h2 className="section-head">Add something new</h2>
        <p className="mt-1 text-ink-2">A new job, another recruiting attempt, an offer you got or turned down.</p>
        <div className="mt-6">
          <SubmitForm mode="append" tracks={tracks.map((t) => ({ id: t.id, name: t.name, slug: t.slug }))} initialSchool={null} referral={null} cities={await cityOptions(db)} />
        </div>
      </section>

      <p className="mt-12"><Link href="/account" className="text-accent-ink underline">Back to your account</Link></p>
    </div>
  );
}
