// F8: moderation, normalization review, taxonomy editor, recompute trigger, metrics, data inspection.
import Link from "next/link";
import { AdminNav } from "@/components/AdminNav";
import { DemoPanel } from "@/components/DemoPanel";
import { DEMO_SCHOOLS, countDemo, demoSchoolsLoaded, resolveDemoSchools } from "@/lib/demo-cohort";
import { DEMO_MODE, demoInNumbers, getSetting } from "@/lib/settings";
import { isAdmin, metrics, openFlags, orgList, pendingNormalizations, sampleCensus, taxonomyCounts } from "@/lib/admin";
import { getDb } from "@/lib/db";
import { lastRecompute } from "@/lib/recompute";
import { currentUserId } from "@/lib/session";
import { ORG_TYPES, ORG_TYPE_LABELS } from "@/lib/taxonomy";
import { addGroupAction, addOrgAction, addRoleAction, addTrackAction, autoResolveAction, flagAction, normalizationAction, recomputeNow } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin", robots: { index: false } };

const box = "border-t-2 border-ink pt-4";
const field = "min-h-9 rounded-[2px] border border-line bg-card px-2 py-1.5 text-sm";

export default async function AdminPage() {
  const db = await getDb();
  if (!(await isAdmin(db, await currentUserId()))) {
    return (
      <div>
        <h1 className="headline">Admin</h1>
        <p className="mt-2 text-sm">Admins only. <Link href="/login" className="text-accent underline">Sign in</Link> with an admin account.</p>
      </div>
    );
  }
  const [m, flags, queue, counts, census, orgs, last, demoPeople, demoMode, demoShown] = await Promise.all([metrics(db), openFlags(db), pendingNormalizations(db), taxonomyCounts(db), sampleCensus(db), orgList(db), lastRecompute(db), countDemo(db), getSetting(db, DEMO_MODE), demoInNumbers(db)]);
  const [demoLoaded, demoResolved] = await Promise.all([demoSchoolsLoaded(db), resolveDemoSchools(db)]);
  return (
    <div className="space-y-8">
      <h1 className="headline">Admin</h1>
      <AdminNav current="/admin" />

      <section className={box}>
        <h2 className="text-2xl">Metrics (last 8 weeks)</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div><div className="text-ink-2">Give-to-get wall views</div><div className="font-display text-xl">{m.wallViews}</div></div>
          <div><div className="text-ink-2">Submissions</div><div className="font-display text-xl">{m.submitCompletes}</div></div>
          <div><div className="text-ink-2">Conversion</div><div className="font-display text-xl">{m.conversion === null ? "n/a" : `${m.conversion}%`}</div></div>
          <div><div className="text-ink-2">Cells with n ≥ 5</div><div className="font-display text-xl">{m.coverage.schoolTrackCells} school×track · {m.coverage.firmGroupCells} firm×group</div></div>
        </div>
        <table className="mt-4 w-full text-sm">
          <thead><tr className="text-left text-ink-2"><th className="font-normal">Week of</th><th className="font-normal">Submissions</th><th className="font-normal">Verified</th></tr></thead>
          <tbody>
            {m.weekly.map((w) => (
              <tr key={w.week} className="border-t border-rule/60"><td>{w.week}</td><td>{w.submissions}</td><td>{w.verified}</td></tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={box}>
        <h2 className="text-2xl">Aggregates</h2>
        <p className="mt-1 text-sm text-ink-2">Last recompute: {last?.finishedAt ? new Date(last.finishedAt).toISOString().replace("T", " ").slice(0, 16) + " UTC" : "never"} {last?.stats ? `· ${JSON.stringify(last.stats)}` : ""}</p>
        <form action={recomputeNow} className="mt-3"><button className="btn min-h-9 px-3 py-1.5 text-sm">Recompute now</button></form>
      </section>

      <section className={box}>
        <h2 className="text-2xl">Demo data</h2>
        <div className="mt-3">
          <DemoPanel initial={{ people: demoPeople, mode: demoMode === "on", inNumbers: demoShown, schools: DEMO_SCHOOLS.length, schoolsAvailable: demoResolved.filter((id) => id !== null).length, schoolsLoaded: demoLoaded.length }} />
        </div>
      </section>

      <section className={box}>
        <h2 className="text-2xl">Moderation queue ({flags.length})</h2>
        <ul className="mt-2 divide-y divide-rule/60 text-sm">
          {flags.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>{f.targetType} #{f.targetId}: {f.reason}</span>
              <span className="flex gap-2">
                <form action={flagAction}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="status" value="dismissed" /><button className="underline">Looks fine</button></form>
                <form action={flagAction}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="status" value="removed" /><button className="text-alert underline">Remove submission</button></form>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className={box}>
        <h2 className="text-2xl">Names to review ({queue.length})</h2>
        <p className="mt-1 text-xs text-ink-2">New employers are now added automatically (kept out of public search) and job titles matched by rule; only what those can&apos;t answer lands here. Names from before that change can be cleared in one go.</p>
        {queue.length ? (
          <form action={autoResolveAction} className="mt-3">
            <button className="btn min-h-9 px-3 py-1.5 text-sm">Match these automatically</button>
          </form>
        ) : null}
        <ul className="mt-2 divide-y divide-rule/60 text-sm">
          {queue.map((q) => (
            <li key={q.id} className="py-2">
              <form action={normalizationAction} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="id" value={q.id} />
                <span className="font-medium">{q.kind}: “{q.rawText}”</span>
                <select name="chosenId" className={field} defaultValue="">
                  <option value="">Reject (no match)</option>
                  {(q.candidates ?? []).map((c) => <option key={c.id} value={c.id}>{c.label} ({c.score.toFixed(2)})</option>)}
                </select>
                <button className="underline">Save</button>
              </form>
            </li>
          ))}
        </ul>
      </section>

      <section className={box}>
        <h2 className="text-2xl">Taxonomy</h2>
        <p className="mt-1 text-sm text-ink-2">{counts.orgs} orgs · {counts.groups} groups · {counts.roles} roles · {counts.tracks} tracks · {counts.schools} schools</p>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <form action={addOrgAction} className="space-y-2">
            <h3 className="text-sm font-semibold">Add organization</h3>
            <input name="name" placeholder="Name" className={`${field} w-full`} required />
            <select name="type" className={`${field} w-full`}>{ORG_TYPES.map((t) => <option key={t} value={t}>{ORG_TYPE_LABELS[t]}</option>)}</select>
            <input name="naics2" placeholder="NAICS sector (e.g. 52)" className={`${field} w-full`} />
            <input name="aliases" placeholder="Aliases, comma-separated" className={`${field} w-full`} />
            <button className="btn min-h-9 px-3 py-1.5 text-sm">Add</button>
          </form>
          <form action={addGroupAction} className="space-y-2">
            <h3 className="text-sm font-semibold">Add group</h3>
            <select name="orgId" className={`${field} w-full`}>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
            <input name="name" placeholder="Group name" className={`${field} w-full`} required />
            <button className="btn min-h-9 px-3 py-1.5 text-sm">Add</button>
          </form>
          <form action={addRoleAction} className="space-y-2">
            <h3 className="text-sm font-semibold">Add role</h3>
            <input name="name" placeholder="Role name" className={`${field} w-full`} required />
            <input name="family" placeholder="Role family (lowercase)" className={`${field} w-full`} required />
            <input name="soc" placeholder="SOC code (optional)" className={`${field} w-full`} />
            <button className="btn min-h-9 px-3 py-1.5 text-sm">Add</button>
          </form>
          <form action={addTrackAction} className="space-y-2">
            <h3 className="text-sm font-semibold">Add track</h3>
            <input name="name" placeholder="Track name" className={`${field} w-full`} required />
            <input name="family" placeholder="Target role family" className={`${field} w-full`} />
            <button className="btn min-h-9 px-3 py-1.5 text-sm">Add</button>
          </form>
        </div>
      </section>

      <section className={box}>
        <h2 className="text-2xl">Loaded public data</h2>
        <p className="mt-1 text-sm text-ink-2">PSEO flows: {counts.pseoFlows} rows · PSEO earnings: {counts.pseoEarnings} rows · J2J: {counts.j2j} rows</p>
        <pre className="mt-2 overflow-x-auto border border-rule bg-card p-2 text-xs">{JSON.stringify(census, null, 1).slice(0, 2000)}</pre>
      </section>
    </div>
  );
}
