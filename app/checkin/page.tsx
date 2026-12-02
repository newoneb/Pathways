// Satisfaction check-in (brief §5): two minutes, private, once in a while. Feeds only the public totals.
import Link from "next/link";
import { PageHead } from "@/components/ExitsView";
import { LoginForm } from "@/components/LoginForm";
import { getDb } from "@/lib/db";
import { latestProfile, ownPositions } from "@/lib/profile";
import { trackOptions } from "@/lib/queries";
import { lastCheckin } from "@/lib/satisfaction";
import { currentUserId } from "@/lib/session";
import { CHOOSE_AGAIN, CHOOSE_AGAIN_LABELS, EXPECTATION_LABELS, LEAVE_INTENTS, LEAVE_LABELS } from "@/lib/taxonomy";
import { checkinAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Satisfaction check-in", robots: { index: false } };

function Scale({ name, label, low, high }: { name: string; label: string; low: string; high: string }) {
  return (
    <fieldset className="mx-0 border-0 p-0">
      <legend className="label">{label}</legend>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-ink-2">{low}</span>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="choice !px-3 !py-1.5">
            <input type="radio" name={name} value={n} className="accent-[var(--color-accent)]" /> {n}
          </label>
        ))}
        <span className="text-sm text-ink-2">{high}</span>
      </div>
    </fieldset>
  );
}

export default async function CheckinPage() {
  const userId = await currentUserId();
  if (!userId)
    return (
      <div className="max-w-xl">
        <PageHead title="Satisfaction check-in">
          <p className="standfirst mt-4">Two minutes: would you choose your path again? Sign in to answer. Only totals are ever shown.</p>
        </PageHead>
        <div className="mt-8"><LoginForm /></div>
      </div>
    );
  const db = await getDb();
  const profile = await latestProfile(db, userId);
  if (!profile)
    return (
      <div className="max-w-xl">
        <PageHead title="Satisfaction check-in" />
        <p className="mt-6">Add your path first, then check in on how it&apos;s going. <Link href="/submit" className="font-semibold text-accent-ink underline">Add your path</Link></p>
      </div>
    );
  const [positions, tracks, last] = await Promise.all([
    ownPositions(db, profile.id),
    trackOptions(db),
    lastCheckin(db, profile.id),
  ]);
  const thisMonth = new Date().toISOString().slice(0, 7);
  return (
    <div className="max-w-2xl">
      <PageHead title="Satisfaction check-in">
        <p className="standfirst mt-4">How is it actually going? Answer privately; only totals for groups of five or more verified people are ever published.</p>
      </PageHead>
      {last?.recordedMonth === thisMonth ? (
        <p className="lock mt-6" role="status" data-testid="checkin-done">
          Thanks: your check-in for this month is saved. It counts after the next hourly update. You can change your answers below until the month ends.
        </p>
      ) : null}
      <form action={checkinAction} className="mt-8 space-y-6 border-t-2 border-ink pt-4">
        {positions.length ? (
          <label className="block">
            <span className="label">About which job?</span>
            <select name="positionId" className="field" defaultValue={String(positions.sort((a, b) => b.start - a.start)[0].id)}>
              {positions.map((p) => <option key={p.id} value={p.id}>{p.role} at {p.org} ({p.start})</option>)}
            </select>
          </label>
        ) : null}
        <fieldset className="mx-0 border-0 p-0">
          <legend className="label">Knowing what you know now, would you choose this path again?</legend>
          <div className="flex flex-wrap gap-2">
            {CHOOSE_AGAIN.map((c) => (
              <label key={c} className="choice"><input type="radio" name="again" value={c} required className="accent-[var(--color-accent)]" /> {CHOOSE_AGAIN_LABELS[c]}</label>
            ))}
          </div>
        </fieldset>
        <label className="block">
          <span className="label">Compared with what you expected</span>
          <select name="expectations" className="field" defaultValue="">
            <option value="">Skip</option>
            {["2", "1", "0", "-1", "-2"].map((k) => <option key={k} value={k}>{EXPECTATION_LABELS[k]}</option>)}
          </select>
        </label>
        <Scale name="pay" label="Satisfaction with pay" low="Low" high="High" />
        <Scale name="workLife" label="Work-life balance" low="Poor" high="Great" />
        <Scale name="growth" label="Learning and growth" low="Little" high="A lot" />
        <label className="block">
          <span className="label">Plans</span>
          <select name="leave" className="field" defaultValue="">
            <option value="">Skip</option>
            {LEAVE_INTENTS.map((l) => <option key={l} value={l}>{LEAVE_LABELS[l]}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="label">If you could choose again, what would you pick instead? (skip if the same)</span>
          <select name="alt" className="field" defaultValue="">
            <option value="">The same, or not sure</option>
            {tracks.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <button className="btn">Save my check-in</button>
      </form>
      <p className="mt-6 text-sm text-ink-2">See the totals: <Link href="/satisfaction" className="text-accent-ink underline">the Exits Satisfaction Index</Link>.</p>
    </div>
  );
}
