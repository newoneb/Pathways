"use client";
// F1 multi-step form: school & major → GPA band → interests → positions → attempts. Target: under 3 minutes.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Autocomplete, type Choice } from "./Autocomplete";
import { CIP2, COMP_BANDS, DEGREE_LEVELS, GPA_BANDS, GPA_LABELS, HOURS_BANDS, INTERESTS, OFFER_DECISION_LABELS, OFFER_DECISIONS, OFFER_REASON_LABELS, OFFER_REASONS, OUTCOME_LABELS, OUTCOMES, STAGE_LABELS, STAGES } from "@/lib/taxonomy";

type Position = { org: Choice; group: Choice; role: Choice; startYear: string; endYear: string; compBand: string; satisfaction: string; hoursBand: string; cityId: string };
type Offer = { org: Choice; decision: string; reasons: string[]; cycleYear: string; compBand: string; trackId: string };
type Attempt = { trackId: string; cycleYear: string; stageReached: string; outcome: string; next: string };
type Done = { devLink?: string; shareToken?: string | null; queued: number; emailSent: boolean; profileId?: number };

const blankChoice = (): Choice => ({ id: null, label: "" });
const blankPosition = (year: number): Position => ({ org: blankChoice(), group: blankChoice(), role: blankChoice(), startYear: String(year), endYear: "", compBand: "", satisfaction: "", hoursBand: "", cityId: "" });
const blankOffer = (year: number): Offer => ({ org: blankChoice(), decision: "accepted", reasons: [], cycleYear: String(year - 1), compBand: "", trackId: "" });
const blankAttempt = (year: number): Attempt => ({ trackId: "", cycleYear: String(year - 1), stageReached: "interviewed", outcome: "no_offer", next: "" });
const STEPS = ["About you", "Grades & interests", "Your jobs", "What you tried for", "Confirm"];
const input = "field";

export function SubmitForm({ tracks, initialSchool, referral, cities = [], mode = "self" }: { tracks: { id: number; name: string }[]; initialSchool: Choice | null; referral: string | null; cities?: { id: number; name: string }[]; mode?: "self" | "admin" | "append" }) {
  const admin = mode === "admin";
  const append = mode === "append";
  const router = useRouter();
  const [consentNote, setConsentNote] = useState("");
  const [provenance, setProvenance] = useState("founder_entered");
  const thisYear = new Date().getFullYear();
  const [step, setStep] = useState(mode === "append" ? 2 : 0);
  const [email, setEmail] = useState("");
  const [school, setSchool] = useState<Choice>(initialSchool ?? blankChoice());
  const [gradYear, setGradYear] = useState(String(thisYear));
  const [degreeLevel, setDegreeLevel] = useState("bachelors");
  const [major, setMajor] = useState("45");
  const [gpa, setGpa] = useState("");
  const [interests, setInterests] = useState<string[]>([]);
  const [positions, setPositions] = useState<Position[]>([blankPosition(thisYear)]);
  const [attempts, setAttempts] = useState<Attempt[]>([blankAttempt(thisYear)]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [originalTrack, setOriginalTrack] = useState("");
  const [reminders, setReminders] = useState(false);
  const [attest13, setAttest13] = useState(false);
  const [attestAdult, setAttestAdult] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);

  const setPos = (i: number, p: Partial<Position>) => setPositions(positions.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const setAtt = (i: number, a: Partial<Attempt>) => setAttempts(attempts.map((x, j) => (j === i ? { ...x, ...a } : x)));
  const filledPositions = positions.filter((p) => p.org.label.trim() && p.role.label.trim());
  const filledAttempts = attempts.filter((a) => a.trackId);
  const setOff = (i: number, o: Partial<Offer>) => setOffers(offers.map((x, j) => (j === i ? { ...x, ...o } : x)));
  const filledOffers = offers.filter((o) => o.org.id);

  async function submit() {
    setBusy(true);
    setErrors([]);
    const body = {
      email,
      attest13,
      attestAdultOrEnrolled: attestAdult,
      schoolId: school.id,
      gradYear: Number(gradYear),
      degreeLevel,
      majorCip2: major,
      gpaBand: gpa,
      interests,
      referral,
      positions: filledPositions.map((p) => ({
        orgId: p.org.id,
        orgName: p.org.label,
        groupId: p.group.id,
        groupName: p.group.label || undefined,
        roleId: p.role.id,
        roleName: p.role.label,
        startYear: Number(p.startYear),
        endYear: p.endYear ? Number(p.endYear) : null,
        compBand: p.compBand || null,
        satisfaction: p.satisfaction ? Number(p.satisfaction) : null,
        hoursBand: p.hoursBand || null,
        cityId: p.cityId ? Number(p.cityId) : null,
      })),
      offers: filledOffers.map((o) => ({ orgId: o.org.id, cycleYear: Number(o.cycleYear), decision: o.decision, reasons: o.reasons, compBand: o.compBand || null, trackId: o.trackId ? Number(o.trackId) : null })),
      originalTrackId: originalTrack ? Number(originalTrack) : null,
      remindersOptIn: reminders,
      attempts: filledAttempts.map((a) => ({
        trackId: Number(a.trackId),
        cycleYear: Number(a.cycleYear),
        stageReached: a.stageReached,
        outcome: a.outcome,
        nextPositionIndex: a.next === "" ? null : filledPositions.indexOf(positions[Number(a.next)]),
      })),
    };
    try {
      const res = await fetch(admin ? "/api/admin/entry" : append ? "/api/profile/append" : "/api/submit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(admin ? { ...body, consentEvidence: consentNote, provenance } : body) });
      const data = await res.json();
      if (!data.ok) setErrors(data.errors ?? ["Something went wrong."]);
      else {
        setDone(data);
        if (append) router.refresh(); // the list of your path above the form shows the new items
      }
    } catch {
      setErrors(["Network error. Please try again."]);
    } finally {
      setBusy(false);
    }
  }

  if (done && append) {
    return (
      <div className="space-y-4 border-y-2 border-ink py-6" data-testid="append-done">
        <h2 className="text-3xl">Added to your path.</h2>
        <p>It counts in the numbers after the next hourly update.{done.queued > 0 ? ` We couldn't match ${done.queued} name(s) to our list; a person will review them.` : ""}</p>
        <p className="flex flex-wrap gap-3">
          <Link href="/account" className="btn">Back to your account</Link>
          <a href="/account/path#add" className="btn-quiet text-accent-ink">Add more</a>
        </p>
      </div>
    );
  }

  if (done && admin) {
    return (
      <div className="space-y-4 border-y-2 border-ink py-6" data-testid="admin-entry-done">
        <h2 className="text-3xl">Saved as record #{done.profileId}.</h2>
        <p>It will count after the next hourly update (or press Recompute on the admin page).{done.queued > 0 ? ` ${done.queued} name(s) went to the review queue.` : ""}</p>
        <p className="flex flex-wrap gap-3">
          <Link href={`/admin/records/${done.profileId}`} className="btn">Open the record</Link>
          <a href="/admin/entry" className="btn-quiet text-accent-ink">Enter another</a>
        </p>
      </div>
    );
  }

  if (done) {
    return (
      <div className="space-y-4 border-y-2 border-ink py-6" data-testid="submit-done">
        <h2 className="text-3xl">Thank you. Your path is in.</h2>
        <p className="max-w-[65ch]">
          Full breakdowns are unlocked on this device for 30 days.{" "}
          {done.emailSent ? (
            <>We sent a link to <strong>{email}</strong> (check spam too). Click it to verify your submission so it counts fully.</>
          ) : (
            <>We couldn&apos;t send the verification email just now. Your path is saved and counts at a quarter weight until it&apos;s verified; sign in later with <strong>{email}</strong> and confirm it on your account page.</>
          )}{" "}
          It&apos;ll appear in the numbers after the next hourly update.
        </p>
        {done.queued > 0 ? <p className="text-ink-2">We couldn&apos;t match {done.queued} name(s) to our list. A person will review them; nothing you typed appears publicly.</p> : null}
        {done.devLink ? (
          <p className="empty note">
            Dev mode (no email provider configured): <a href={done.devLink} className="underline" data-testid="dev-verify-link">verify link</a>
          </p>
        ) : null}
        {done.shareToken ? (
          <Link href={`/share?d=${done.shareToken}`} className="btn">
            See and share “People with my profile end up in…”
          </Link>
        ) : null}
      </div>
    );
  }

  return (
    <div className="max-w-2xl">
      <div>
        <p className="tabular text-sm text-ink-2" aria-live="polite">
          Step {step + 1} of {STEPS.length}: <span className="font-semibold text-ink">{STEPS[step]}</span>
        </p>
        <ol className="mt-2 grid grid-cols-5 gap-1" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li key={s} className={`h-1 ${i <= step ? "bg-accent" : "bg-rule"}`}>
              <span className="sr-only">
                {s}
                {i < step ? " (done)" : i === step ? " (current)" : ""}
              </span>
            </li>
          ))}
        </ol>
      </div>

      <div className="mt-8 space-y-6">
        {step === 0 ? (
          <>
            <label className="block">
              <span className="label">{admin ? "Contributor's email (optional)" : "Email"}</span>
              <input className={input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={admin ? "Leave blank if they didn't share one" : "you@school.edu"} required={!admin} autoComplete={admin ? "off" : "email"} />
              <span className="note mt-1 block">{admin ? "With an email, they can later sign in to see, update or delete their record." : "A .edu or work email counts fully once verified. It is never shown to anyone."}</span>
            </label>
            <Autocomplete kinds="school" label="School" value={school} onChange={setSchool} allowFreeText={false} placeholder="Start typing your school" />
            <div className="grid gap-4 sm:grid-cols-[8rem_9rem_minmax(0,1fr)]">
              <label className="block">
                <span className="label">Graduation year</span>
                <input className={input} type="number" min={1960} max={thisYear + 6} value={gradYear} onChange={(e) => setGradYear(e.target.value)} />
              </label>
              <label className="block">
                <span className="label">Degree</span>
                <select className={input} value={degreeLevel} onChange={(e) => setDegreeLevel(e.target.value)}>
                  {DEGREE_LEVELS.map((d) => (
                    <option key={d} value={d}>{d[0].toUpperCase() + d.slice(1)}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="label">Major</span>
                <select className={input} value={major} onChange={(e) => setMajor(e.target.value)}>
                  {Object.entries(CIP2).map(([c, n]) => (
                    <option key={c} value={c}>{n}</option>
                  ))}
                </select>
              </label>
            </div>
          </>
        ) : null}

        {step === 1 ? (
          <>
            <fieldset>
              <legend className="label">GPA band</legend>
              <p className="note">Stored only as a band, never the exact number.</p>
              <div className={`mt-3 grid grid-cols-2 gap-2 ${admin ? "sm:grid-cols-6" : "sm:grid-cols-5"}`}>
                {GPA_BANDS.map((g) => (
                  <label key={g} className="choice tabular justify-center">
                    <input type="radio" name="gpa" value={g} className="sr-only" checked={gpa === g} onChange={() => setGpa(g)} />
                    {GPA_LABELS[g]}
                  </label>
                ))}
                {admin ? (
                  // D-052: an admin entering someone else's path may not know their GPA.
                  <label className="choice justify-center">
                    <input type="radio" name="gpa" value="unknown" className="sr-only" checked={gpa === "unknown"} onChange={() => setGpa("unknown")} />
                    Not known
                  </label>
                ) : null}
              </div>
            </fieldset>
            <fieldset>
              <legend className="label">Interests, up to 5</legend>
              <div className="flex flex-wrap gap-2">
                {INTERESTS.map((i) => {
                  const on = interests.includes(i);
                  return (
                    <button type="button" key={i} aria-pressed={on} onClick={() => setInterests(on ? interests.filter((x) => x !== i) : interests.length < 5 ? [...interests, i] : interests)} className="toggle">
                      {i.replace("-", " ")}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <p className="text-ink-2">Your jobs and programs, oldest first. Include ones you&apos;re starting soon. Years only.</p>
            {positions.map((p, i) => (
              <fieldset key={i} className="mx-0 min-w-0 space-y-4 border-0 border-t-2 border-solid border-ink p-0 pt-3">
                <legend className="sr-only">Position {i + 1}</legend>
                <p aria-hidden className="font-semibold">Position {i + 1}</p>
                <Autocomplete kinds="org" label="Organization" value={p.org} onChange={(c) => setPos(i, { org: c, group: blankChoice() })} placeholder="e.g. Deloitte, Evercore, Google" />
                {p.org.id ? <Autocomplete kinds="group" label="Group or team (optional)" value={p.group} filterSub={p.org.label} onChange={(c) => setPos(i, { group: c })} placeholder="e.g. Restructuring" /> : null}
                <Autocomplete kinds="role" label="Role" value={p.role} onChange={(c) => setPos(i, { role: c })} placeholder="e.g. Investment Banking Analyst" />
                <div className="grid grid-cols-2 gap-3">
                  <label className="block"><span className="label">Start year</span><input className={input} type="number" value={p.startYear} onChange={(e) => setPos(i, { startYear: e.target.value })} /></label>
                  <label className="block"><span className="label">End year</span><input className={input} type="number" value={p.endYear} placeholder="Current" onChange={(e) => setPos(i, { endYear: e.target.value })} /></label>
                </div>
                <details>
                  <summary className="cursor-pointer text-ink-2 underline">More details, optional</summary>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="block"><span className="label">City</span><select className={input} value={p.cityId} onChange={(e) => setPos(i, { cityId: e.target.value })}><option value="">Skip</option>{cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
                    <label className="block"><span className="label">Pay band</span><select className={input} value={p.compBand} onChange={(e) => setPos(i, { compBand: e.target.value })}><option value="">Skip</option>{COMP_BANDS.map((b) => <option key={b}>{b}</option>)}</select></label>
                    <label className="block"><span className="label">Hours / week</span><select className={input} value={p.hoursBand} onChange={(e) => setPos(i, { hoursBand: e.target.value })}><option value="">Skip</option>{HOURS_BANDS.map((b) => <option key={b}>{b}</option>)}</select></label>
                    <label className="block"><span className="label">Satisfaction</span><select className={input} value={p.satisfaction} onChange={(e) => setPos(i, { satisfaction: e.target.value })}><option value="">Skip</option>{[1, 2, 3, 4, 5].map((s) => <option key={s} value={s}>{s} / 5</option>)}</select></label>
                  </div>
                </details>
                {positions.length > 1 ? <button type="button" className="text-sm text-alert underline" onClick={() => setPositions(positions.filter((_, j) => j !== i))}>Remove</button> : null}
              </fieldset>
            ))}
            <button type="button" className="btn-quiet text-accent-ink" onClick={() => setPositions([...positions, blankPosition(thisYear)])}>Add another position</button>
          </>
        ) : null}

        {step === 3 ? (
          <>
            <p className="text-ink-2">What did you try for, and how did it go? This is the part nobody else shows, and the part that helps the next person most.</p>
            <label className="block">
              <span className="label">When you started college, what were you aiming for? (optional)</span>
              <select className={input} value={originalTrack} onChange={(e) => setOriginalTrack(e.target.value)}>
                <option value="">Skip</option>
                {tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            {attempts.map((a, i) => (
              <fieldset key={i} className="mx-0 min-w-0 space-y-4 border-0 border-t-2 border-solid border-ink p-0 pt-3">
                <legend className="sr-only">Attempt {i + 1}</legend>
                <p aria-hidden className="font-semibold">Attempt {i + 1}</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block"><span className="label">I tried for</span><select className={input} value={a.trackId} onChange={(e) => setAtt(i, { trackId: e.target.value })}><option value="">Choose…</option>{tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
                  <label className="block"><span className="label">Recruiting year</span><input className={input} type="number" value={a.cycleYear} onChange={(e) => setAtt(i, { cycleYear: e.target.value })} /></label>
                  <label className="block"><span className="label">How far I got</span><select className={input} value={a.stageReached} onChange={(e) => setAtt(i, { stageReached: e.target.value })}>{STAGES.map((s) => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}</select></label>
                  <label className="block"><span className="label">How it turned out</span><select className={input} value={a.outcome} onChange={(e) => setAtt(i, { outcome: e.target.value })}>{OUTCOMES.map((o) => <option key={o} value={o}>{OUTCOME_LABELS[o]}</option>)}</select></label>
                </div>
                <label className="block"><span className="label">What I did next</span>
                  <select className={input} value={a.next} onChange={(e) => setAtt(i, { next: e.target.value })}>
                    <option value="">Not yet / prefer not to say</option>
                    {positions.map((p, j) => (p.org.label && p.role.label ? <option key={j} value={j}>{p.role.label} at {p.org.label}</option> : null))}
                  </select>
                </label>
                {attempts.length > 1 ? <button type="button" className="text-sm text-alert underline" onClick={() => setAttempts(attempts.filter((_, j) => j !== i))}>Remove</button> : null}
              </fieldset>
            ))}
            <button type="button" className="btn-quiet text-accent-ink" onClick={() => setAttempts([...attempts, blankAttempt(thisYear)])}>Add another attempt</button>

            <div className="space-y-4 border-t border-rule pt-6">
              <p className="font-semibold">Offers you received (optional)</p>
              <p className="text-ink-2">Including the ones you turned down, and why. This powers the offer comparisons; it&apos;s only ever shown as totals.</p>
              {offers.map((o, i) => (
                <fieldset key={i} className="mx-0 min-w-0 space-y-4 border-0 border-t-2 border-solid border-ink p-0 pt-3">
                  <legend className="sr-only">Offer {i + 1}</legend>
                  <p aria-hidden className="font-semibold">Offer {i + 1}</p>
                  <Autocomplete kinds="org" label="Employer" value={o.org} allowFreeText={false} onChange={(c) => setOff(i, { org: c })} placeholder="e.g. Deloitte, Evercore, Google" />
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="block"><span className="label">Year</span><input className={input} type="number" value={o.cycleYear} onChange={(e) => setOff(i, { cycleYear: e.target.value })} /></label>
                    <label className="block"><span className="label">What you decided</span><select className={input} value={o.decision} onChange={(e) => setOff(i, { decision: e.target.value })}>{OFFER_DECISIONS.map((d) => <option key={d} value={d}>{OFFER_DECISION_LABELS[d]}</option>)}</select></label>
                    <label className="block"><span className="label">Pay band</span><select className={input} value={o.compBand} onChange={(e) => setOff(i, { compBand: e.target.value })}><option value="">Skip</option>{COMP_BANDS.map((b) => <option key={b}>{b}</option>)}</select></label>
                  </div>
                  <div>
                    <span className="label">Main reasons, up to 3</span>
                    <div className="flex flex-wrap gap-2">
                      {OFFER_REASONS.map((r) => {
                        const on = o.reasons.includes(r);
                        return (
                          <button type="button" key={r} aria-pressed={on} className="toggle" onClick={() => setOff(i, { reasons: on ? o.reasons.filter((x) => x !== r) : o.reasons.length < 3 ? [...o.reasons, r] : o.reasons })}>
                            {OFFER_REASON_LABELS[r]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <button type="button" className="text-sm text-alert underline" onClick={() => setOffers(offers.filter((_, j) => j !== i))}>Remove</button>
                </fieldset>
              ))}
              <button type="button" className="btn-quiet text-accent-ink" onClick={() => setOffers([...offers, blankOffer(thisYear)])}>{offers.length ? "Add another offer" : "Add an offer"}</button>
            </div>
          </>
        ) : null}

        {step === 4 ? (
          <>
            <ul className="space-y-2 border-y border-rule py-4">
              <li>Your path is never shown individually. It only counts inside groups of 5+ verified people.</li>
              <li>Firms and groups with fewer than 15 verified paths only count toward their category.</li>
              <li>You can delete everything in one click from your account page.</li>
            </ul>
            {append ? (
              <p className="text-ink-2">This adds what you entered to your existing path. Nothing else changes.</p>
            ) : admin ? (
              <>
                <label className="choice"><input type="checkbox" checked={attest13} onChange={(e) => setAttest13(e.target.checked)} className="size-4 accent-[#0d6b4e]" /> The contributor agreed to share this with Exits, knowing it&apos;s only ever shown in totals.</label>
                <label className="block"><span className="label">How and when they agreed (kept private, required)</span><input className={input} value={consentNote} onChange={(e) => setConsentNote(e.target.value)} placeholder="e.g. Agreed on a call, Dec 2026" /></label>
                <label className="choice"><input type="checkbox" checked={attestAdult} onChange={(e) => setAttestAdult(e.target.checked)} className="size-4 accent-[#0d6b4e]" /> They are 18 or older, or enrolled in college.</label>
                <label className="block"><span className="label">How sure are we?</span><select className={input} value={provenance} onChange={(e) => setProvenance(e.target.value)}><option value="founder_entered">Founder-entered (told to us directly)</option><option value="evidence_verified">Evidence-verified (we saw proof, e.g. an offer letter)</option></select></label>
                {email ? <label className="choice"><input type="checkbox" checked={reminders} onChange={(e) => setReminders(e.target.checked)} className="size-4 accent-[#0d6b4e]" /> They asked for a yearly reminder email to update their outcome.</label> : null}
              </>
            ) : (
              <>
                <label className="choice"><input type="checkbox" checked={attest13} onChange={(e) => setAttest13(e.target.checked)} className="size-4 accent-[#0d6b4e]" /> I am at least 13 years old.</label>
                <label className="choice"><input type="checkbox" checked={attestAdult} onChange={(e) => setAttestAdult(e.target.checked)} className="size-4 accent-[#0d6b4e]" /> I am 18 or older, or currently enrolled in college.</label>
                <label className="choice"><input type="checkbox" checked={reminders} onChange={(e) => setReminders(e.target.checked)} className="size-4 accent-[#0d6b4e]" /> Optional: email me once a year to update how things are going. Unsubscribe any time.</label>
              </>
            )}
          </>
        ) : null}
      </div>

      {errors.length ? (
        <ul className="mt-6 list-disc space-y-1 border border-alert bg-alert-tint p-3 pl-7 text-alert" role="alert">
          {errors.map((e) => <li key={e}>{e}</li>)}
        </ul>
      ) : null}

      <div className="mt-8 flex items-center justify-between border-t border-rule pt-5">
        <button type="button" className="btn-quiet text-ink-2 disabled:invisible" disabled={step === 0 || (append && step === 2)} onClick={() => setStep(step - 1)}>Back</button>
        {step < STEPS.length - 1 ? (
          <button type="button" className="btn" disabled={(step === 0 && !email && !admin) || (step === 1 && !gpa)} onClick={() => setStep(step + 1)}>Continue</button>
        ) : (
          <button type="button" className="btn" disabled={busy || (!append && (!attest13 || !attestAdult)) || (admin && consentNote.trim().length < 4)} onClick={submit}>{busy ? "Saving…" : admin ? "Save record" : append ? "Add to my path" : "Submit my path"}</button>
        )}
      </div>
    </div>
  );
}
