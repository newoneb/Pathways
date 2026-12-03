// Records list (brief §9): filter by review status and source, search, approve or reject in bulk.
import Link from "next/link";
import { AdminNav, AdminOnly } from "@/components/AdminNav";
import { isAdmin } from "@/lib/admin";
import { getDb } from "@/lib/db";
import { PROVENANCE_LABELS, listRecords, recordCounts } from "@/lib/records";
import { currentUserId } from "@/lib/session";
import { reviewAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Records · Admin", robots: { index: false } };

type SP = { status?: string; source?: string; q?: string; deleted?: string };
const SOURCE: Record<string, string> = { self: "Self-submitted", founder: "Founder entry", csv: "CSV import", enrichment: "Enrichment import" };

export default async function RecordsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const db = await getDb();
  if (!(await isAdmin(db, await currentUserId()))) return <AdminOnly />;
  const sp = await searchParams;
  const [rows, counts] = await Promise.all([listRecords(db, sp), recordCounts(db)]);
  const filters: [string, string, number][] = [
    ["", "All", counts.approved + counts.pending + counts.rejected], ["pending", "Waiting for review", counts.pending], ["approved", "Approved", counts.approved], ["rejected", "Rejected", counts.rejected],
  ];
  return (
    <div className="space-y-6">
      <h1 className="headline">Records</h1>
      <AdminNav current="/admin/records" />
      {sp.deleted ? <p className="lock" role="status">Record deleted. It leaves the public numbers at the next recompute.</p> : null}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <ul className="flex flex-wrap gap-2">
          {filters.map(([v, label, n]) => (
            <li key={label}>
              <Link href={`/admin/records${v ? `?status=${v}` : ""}`} aria-pressed={(sp.status ?? "") === v} className="seg inline-block no-underline">
                {label} <span className="tabular text-ink-2">{n}</span>
              </Link>
            </li>
          ))}
        </ul>
        <form className="flex gap-2" method="get">
          {sp.status ? <input type="hidden" name="status" value={sp.status} /> : null}
          <input name="q" defaultValue={sp.q ?? ""} placeholder="Record #, email or school" className="field !min-h-9 !py-1.5 text-sm" aria-label="Search records" />
          <button className="btn !min-h-9 !py-1.5">Search</button>
        </form>
      </div>
      <p className="text-sm text-ink-2">
        {counts.self} self-submitted · {counts.founder} founder-entered · {counts.csv} from CSV · {counts.enrichment} from enrichment. Only approved records count in public numbers.
      </p>
      <form action={reviewAction}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-ink text-left text-ink-2">
                <th className="py-2 pr-2 font-normal"><span className="sr-only">Select</span></th>
                <th className="py-2 pr-3 font-normal">#</th>
                <th className="py-2 pr-3 font-normal">School, class</th>
                <th className="py-2 pr-3 font-normal">Email</th>
                <th className="py-2 pr-3 font-normal">Source</th>
                <th className="py-2 pr-3 font-normal">Provenance</th>
                <th className="py-2 pr-3 font-normal">Review</th>
                <th className="py-2 font-normal">Added</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-rule">
                  <td className="py-2 pr-2"><input type="checkbox" name="id" value={r.id} aria-label={`Select record ${r.id}`} className="size-4" /></td>
                  <td className="tabular py-2 pr-3"><Link className="font-semibold text-accent-ink underline" href={`/admin/records/${r.id}`}>{r.id}</Link></td>
                  <td className="py-2 pr-3">{r.school ?? "No school"}, {r.gradYear}</td>
                  <td className="py-2 pr-3">{r.email ?? <span className="text-ink-2">none</span>}</td>
                  <td className="py-2 pr-3">{SOURCE[r.source] ?? r.source}</td>
                  <td className="py-2 pr-3">{PROVENANCE_LABELS[r.provenance]}{r.provenance === "self_reported" && r.verifiedAt ? ", email verified" : ""}</td>
                  <td className="py-2 pr-3">{r.review}</td>
                  <td className="tabular py-2">{r.createdAt.toISOString().slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length === 0 ? <p className="empty mt-4">No records match.</p> : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn" name="status" value="approved">Approve selected</button>
          <button className="btn-quiet border border-rule no-underline" name="status" value="pending">Mark for review</button>
          <button className="btn-quiet border border-alert text-alert" name="status" value="rejected">Reject selected</button>
        </div>
      </form>
    </div>
  );
}
