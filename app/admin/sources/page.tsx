// Job boards the opening watcher reads every hour (D-068), with what each returned last time.
import { AdminNav, AdminOnly } from "@/components/AdminNav";
import { isAdmin } from "@/lib/admin";
import { getDb } from "@/lib/db";
import { currentUserId } from "@/lib/session";
import { JOB_KINDS, listSources } from "@/lib/watch";
import { addSourceAction, runStepAction, toggleSourceAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Job boards", robots: { index: false } };

export default async function SourcesAdmin({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string; ran?: string }> }) {
  const sp = await searchParams;
  const db = await getDb();
  if (!(await isAdmin(db, await currentUserId()))) return <AdminOnly />;
  const { sources, open, all } = await listSources(db);
  return (
    <div className="space-y-8">
      <AdminNav current="/admin/sources" />
      <header>
        <h1 className="headline">Job boards</h1>
        <p className="mt-2 max-w-3xl text-ink-2">
          The live board fills itself: every hour it reads the community internship list and these employers&apos; public job boards, adds new internships and closes ones taken
          down. {open.toLocaleString("en-US")} found postings are open now ({all.toLocaleString("en-US")} in all). Careers sites on Workday, Oracle or Taleo (most big banks) have no public feed; post those by hand.
        </p>
      </header>
      {sp.error ? <p role="alert" className="text-alert">{sp.error}</p> : null}
      {sp.ran ? <pre className="max-w-full overflow-x-auto whitespace-pre-wrap border border-rule p-3 text-sm">{sp.ran}</pre> : null}

      <section className="flex flex-wrap gap-2">
        {[["list", "Read the community list now"], ["boards", "Read job boards now"], ["discover", "Look for more boards now"]].map(([step, label]) => (
          <form key={step} action={runStepAction}>
            <input type="hidden" name="step" value={step} />
            <button className="btn-quiet border border-rule no-underline">{label}</button>
          </form>
        ))}
      </section>

      <form action={addSourceAction} className="grid max-w-3xl gap-3 border-t-2 border-ink pt-4 sm:grid-cols-[1fr_10rem_1fr_auto] sm:items-end">
        <label className="block">
          <span className="label">Employer</span>
          <input name="orgName" required className="field" placeholder="Jane Street" />
        </label>
        <label className="block">
          <span className="label">System</span>
          <select name="kind" className="field">
            {JOB_KINDS.map((k) => (
              <option key={k} value={k}>{k[0].toUpperCase() + k.slice(1)}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Board name or link</span>
          <input name="token" required className="field" placeholder="janestreet or https://boards.greenhouse.io/janestreet" />
        </label>
        <button className="btn">Add</button>
      </form>

      <table className="w-full text-sm">
        <thead>
          <tr className="border-b-2 border-ink text-left">
            <th className="py-2 pr-3">Employer</th>
            <th className="py-2 pr-3">Board</th>
            <th className="py-2 pr-3">Last check</th>
            <th className="py-2" />
          </tr>
        </thead>
        <tbody>
          {sources.map((s) => (
            <tr key={s.id} className={`border-b border-rule ${s.enabled ? "" : "text-ink-2"}`}>
              <td className="py-2 pr-3">{s.org}</td>
              <td className="py-2 pr-3">
                {s.kind}: {s.token} <span className="text-ink-2">({s.found})</span>
              </td>
              <td className="py-2 pr-3">{s.lastCheckedAt ? `${s.lastCheckedAt.toISOString().slice(0, 16).replace("T", " ")} · ${s.lastStatus ?? ""}` : "not yet"}</td>
              <td className="py-2 text-right">
                <form action={toggleSourceAction}>
                  <input type="hidden" name="id" value={s.id} />
                  <input type="hidden" name="enabled" value={s.enabled ? "0" : "1"} />
                  <button className="btn-quiet underline">{s.enabled ? "Turn off" : "Turn on"}</button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
