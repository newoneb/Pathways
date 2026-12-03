// One record (brief §9): edit core fields, provenance and review status; delete rows or the whole
// record; see and add consent records.
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminNav, AdminOnly } from "@/components/AdminNav";
import { isAdmin } from "@/lib/admin";
import { getDb } from "@/lib/db";
import { PROVENANCES, PROVENANCE_LABELS, REVIEW_STATUSES, getRecord } from "@/lib/records";
import { currentUserId } from "@/lib/session";
import { CIP2, DEGREE_LEVELS, GPA_BANDS, OFFER_DECISION_LABELS } from "@/lib/taxonomy";
import { consentAction, deleteRecordAction, deleteRowAction, updateRecordAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Record · Admin", robots: { index: false } };

function DeleteRow({ profileId, kind, rowId }: { profileId: number; kind: string; rowId: number }) {
  return (
    <form action={deleteRowAction} className="inline">
      <input type="hidden" name="profileId" value={profileId} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="rowId" value={rowId} />
      <button className="text-sm text-alert underline">Delete</button>
    </form>
  );
}

function Rows({ title, items, kind, profileId }: { title: string; items: { id: number; text: string }[]; kind: string; profileId: number }) {
  return (
    <section className="space-y-2">
      <h2 className="section-head !text-lg">{title}</h2>
      {items.length ? (
        <ul>
          {items.map((i) => (
            <li key={i.id} className="flex items-baseline justify-between gap-4 border-b border-rule py-2 text-sm">
              <span>{i.text}</span>
              <DeleteRow profileId={profileId} kind={kind} rowId={i.id} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-2">None.</p>
      )}
    </section>
  );
}

export default async function RecordPage({ params }: { params: Promise<{ id: string }> }) {
  const db = await getDb();
  if (!(await isAdmin(db, await currentUserId()))) return <AdminOnly />;
  const id = Number((await params).id);
  const r = Number.isInteger(id) ? await getRecord(db, id) : null;
  if (!r) notFound();
  const p = r.profile;
  const sel = "field !min-h-9 !py-1.5 text-sm";
  return (
    <div className="space-y-8">
      <h1 className="headline">Record #{p.id}</h1>
      <AdminNav current="/admin/records" />
      <p className="text-sm text-ink-2">
        {r.school ?? "No school"} · class of {p.gradYear} · {r.email ?? "no email (founder-entered)"} · source: {p.source} · added {p.createdAt.toISOString().slice(0, 10)}
        {p.verifiedAt ? " · email verified" : ""}
        {r.reminders ? " · yearly reminders on" : ""}
      </p>

      <form action={updateRecordAction} className="grid max-w-4xl gap-3 border-t-2 border-ink pt-4 sm:grid-cols-3">
        <input type="hidden" name="id" value={p.id} />
        <label className="block"><span className="label">Graduation year</span><input name="gradYear" type="number" defaultValue={p.gradYear} className={sel} /></label>
        <label className="block"><span className="label">Degree</span><select name="degreeLevel" defaultValue={p.degreeLevel} className={sel}>{DEGREE_LEVELS.map((d) => <option key={d}>{d}</option>)}</select></label>
        <label className="block"><span className="label">Major</span><select name="majorCip2" defaultValue={p.majorCip2} className={sel}>{Object.entries(CIP2).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>
        <label className="block"><span className="label">GPA band</span><select name="gpaBand" defaultValue={p.gpaBand ?? "unknown"} className={sel}>{GPA_BANDS.map((g) => <option key={g}>{g}</option>)}<option value="unknown">Not known</option></select></label>
        <label className="block"><span className="label">Provenance</span><select name="provenance" defaultValue={p.provenance} className={sel}>{PROVENANCES.map((v) => <option key={v} value={v}>{PROVENANCE_LABELS[v]}</option>)}</select></label>
        <label className="block"><span className="label">Review status</span><select name="reviewStatus" defaultValue={p.reviewStatus} className={sel}>{REVIEW_STATUSES.map((v) => <option key={v}>{v}</option>)}</select></label>
        <div className="sm:col-span-3"><button className="btn">Save changes</button></div>
      </form>

      <div className="grid gap-10 lg:grid-cols-2">
        <Rows title="Positions" kind="position" profileId={p.id} items={r.positions.map((x) => ({ id: x.id, text: `${x.role} at ${x.org}, ${x.start}–${x.end ?? "now"}${x.comp ? ` · ${x.comp}` : ""}${x.hours ? ` · ${x.hours}h` : ""}${x.sat ? ` · ${x.sat}/5` : ""}` }))} />
        <Rows title="Attempts" kind="attempt" profileId={p.id} items={r.attempts.map((x) => ({ id: x.id, text: `${x.track} ${x.cycle}: ${x.stage}, ${x.outcome}` }))} />
        <Rows title="Offers" kind="offer" profileId={p.id} items={r.offers.map((x) => ({ id: x.id, text: `${x.org} ${x.cycle}: ${OFFER_DECISION_LABELS[x.decision]}${x.reasons.length ? ` (${x.reasons.join(", ")})` : ""}${x.comp ? ` · ${x.comp}` : ""}` }))} />
        <Rows title="Ambitions" kind="intention" profileId={p.id} items={r.intents.map((x) => ({ id: x.id, text: `${x.kind}: ${x.track} (${x.year})` }))} />
        <Rows title="Check-ins" kind="checkin" profileId={p.id} items={r.checkins.map((x) => ({ id: x.id, text: `${x.recordedMonth}: again=${x.chooseAgain}, leave=${x.leaveIntent ?? "?"}` }))} />
        <section className="space-y-2">
          <h2 className="section-head !text-lg">Consent records</h2>
          <ul>
            {r.consents.map((c) => (
              <li key={c.id} className="flex items-baseline justify-between gap-4 border-b border-rule py-2 text-sm">
                <span>
                  {c.kind} · {c.method} · {c.grantedAt.toISOString().slice(0, 10)}
                  {c.evidence ? ` · “${c.evidence}”` : ""}
                  {c.revokedAt ? <strong className="text-alert"> · revoked {c.revokedAt.toISOString().slice(0, 10)}</strong> : null}
                </span>
                {!c.revokedAt ? (
                  <form action={consentAction}>
                    <input type="hidden" name="profileId" value={p.id} />
                    <input type="hidden" name="revoke" value={c.id} />
                    <button className="text-sm text-alert underline">Revoke</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
          <form action={consentAction} className="flex flex-wrap gap-2 pt-2">
            <input type="hidden" name="profileId" value={p.id} />
            <select name="kind" className={sel} aria-label="Consent type"><option value="founder_entry">Contribution</option><option value="reminders">Reminder emails</option></select>
            <input name="evidence" placeholder="How and when they agreed" className={`${sel} min-w-60 flex-1`} aria-label="Consent evidence" />
            <button className="btn !min-h-9 !py-1.5">Add consent</button>
          </form>
        </section>
      </div>

      <form action={deleteRecordAction} className="max-w-xl space-y-2 border border-alert p-4">
        <input type="hidden" name="id" value={p.id} />
        <p className="font-semibold text-alert">Delete this record</p>
        <p className="text-sm">Removes the record and everything attached to it. It leaves the public numbers at the next recompute. Type <strong>delete</strong> to confirm.</p>
        <div className="flex items-center gap-2">
          <input name="confirm" className={sel} aria-label="Type delete to confirm" />
          <button className="btn-quiet shrink-0 border border-alert whitespace-nowrap text-alert no-underline">Delete record</button>
        </div>
      </form>
      <p><Link href="/admin/records" className="text-accent-ink underline">Back to records</Link></p>
    </div>
  );
}
