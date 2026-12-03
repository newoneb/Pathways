// Board postings editor (D-056): add what firms have posted for a cycle; the live board shows it straight away.
import { AdminNav, AdminOnly } from "@/components/AdminNav";
import { OrgField } from "@/components/OrgField";
import { isAdmin } from "@/lib/admin";
import { currentCycle, postingsForAdmin, POSTING_STATUSES } from "@/lib/board";
import { getDb } from "@/lib/db";
import { trackOptions } from "@/lib/queries";
import { currentUserId } from "@/lib/session";
import { deletePostingAction, savePostingAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Board postings", robots: { index: false } };

const field = "field !min-h-9 !py-1.5 text-sm";

export default async function PostingsAdmin({ searchParams }: { searchParams: Promise<{ cycle?: string; saved?: string; error?: string }> }) {
  const db = await getDb();
  if (!(await isAdmin(db, await currentUserId()))) return <AdminOnly />;
  const sp = await searchParams;
  const cycle = /^\d{4}$/.test(sp.cycle ?? "") ? Number(sp.cycle) : currentCycle();
  const [rows, tracks] = await Promise.all([postingsForAdmin(db, cycle), trackOptions(db)]);
  return (
    <div className="space-y-8">
      <AdminNav current="/admin/postings" />
      <header>
        <h1 className="headline">Board postings: summer {cycle}</h1>
        <p className="mt-2 text-ink-2">What each firm has posted. Copy the title, deadline and link from the firm&apos;s own careers page. A firm not in the directory is added automatically.</p>
      </header>
      {sp.saved ? <p className="lock" role="status">Saved.</p> : null}
      {sp.error ? <p className="border border-alert bg-alert-tint p-3 text-alert" role="alert">{sp.error}</p> : null}

      <form action={savePostingAction} className="grid gap-3 border-t-2 border-ink pt-4 sm:grid-cols-2 lg:grid-cols-3">
        <input type="hidden" name="cycle" value={cycle} />
        <div className="sm:col-span-2 lg:col-span-1"><OrgField name="orgName" idName="orgId" label="Firm" /></div>
        <label className="block lg:col-span-2"><span className="label">Program title</span><input name="title" required className="field" placeholder={`e.g. ${cycle} Investment Banking Summer Analyst`} /></label>
        <label className="block"><span className="label">Field</span><select name="trackId" className="field"><option value="">—</option>{tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <label className="block"><span className="label">Status</span><select name="status" className="field" defaultValue="open">{POSTING_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="block"><span className="label">Opens (or expected)</span><input name="opensOn" type="date" className="field" /></label>
        <label className="block"><span className="label">Deadline</span><input name="deadline" type="date" className="field" /></label>
        <label className="block sm:col-span-2"><span className="label">Link to the posting</span><input name="url" type="url" className="field" placeholder="https://" /></label>
        <div className="flex items-end"><button className="btn">Add to the board</button></div>
      </form>

      <section>
        <h2 className="section-head">{rows.length} postings</h2>
        <ul className="mt-2 divide-y divide-rule text-sm">
          {rows.map((r) => (
            <li key={r.id} className="py-3">
              <form action={savePostingAction} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="orgId" value={r.orgId} />
                <input type="hidden" name="orgName" value={r.org} />
                <input type="hidden" name="cycle" value={cycle} />
                <input type="hidden" name="trackId" value={r.trackId ?? ""} />
                <p className="w-full font-medium">{r.org}</p>
                <label className="block min-w-64 flex-1"><span className="label">Title</span><input name="title" defaultValue={r.title} className={field} /></label>
                <label className="block"><span className="label">Status</span><select name="status" defaultValue={r.status} className={field}>{POSTING_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
                <label className="block"><span className="label">Opens</span><input name="opensOn" type="date" defaultValue={r.opensOn ?? ""} className={field} /></label>
                <label className="block"><span className="label">Deadline</span><input name="deadline" type="date" defaultValue={r.deadline ?? ""} className={field} /></label>
                <label className="block min-w-64 flex-1"><span className="label">Link</span><input name="url" type="url" defaultValue={r.url ?? ""} className={field} /></label>
                <button className="btn !min-h-9 !py-1.5 text-sm">Save</button>
                <button formAction={deletePostingAction} className="btn-quiet !min-h-9 text-sm text-alert">Delete</button>
              </form>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
