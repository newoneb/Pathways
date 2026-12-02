"use client";
// The recruiting tracker (brief §3). Updating a status is one tap: "next stage" or "rejected".
import { useState, useTransition } from "react";
import { addAppAction, addConversationAction, deleteAppAction, deleteConversationAction, recordOfferAction, setStageAction, updateAppAction } from "@/app/tracker/actions";
import { Autocomplete, type Choice } from "./Autocomplete";
import { APP_STAGES, APP_STAGE_LABELS, COMP_BANDS, CONVERSATION_KINDS, CONVERSATION_LABELS, OFFER_DECISIONS, OFFER_DECISION_LABELS, OFFER_REASONS, OFFER_REASON_LABELS, type AppStage } from "@/lib/taxonomy";

export type App = { id: number; orgName: string; orgId: number | null; trackId: number | null; track: string | null; cycleYear: number; stage: AppStage; referral: boolean; appliedOn: string | null; stageOn: string | null };
export type Conv = { id: number; orgName: string | null; kind: string; occurredOn: string; ledToReferral: boolean };

const NEXT: Partial<Record<AppStage, AppStage>> = { interested: "applied", networking: "applied", applied: "first_round", online_test: "first_round", first_round: "final_round", final_round: "offer" };
const today = () => new Date().toISOString().slice(0, 10);
const daysSince = (d: string | null) => (d ? Math.max(0, Math.round((Date.now() - Date.parse(d)) / 86_400_000)) : null);
const blank: Choice = { id: null, label: "" };

export function TrackerBoard({ apps, convs, tracks, defaultTrack, cycleYear, canRecordOffers }: { apps: App[]; convs: Conv[]; tracks: { id: number; name: string }[]; defaultTrack: string; cycleYear: number; canRecordOffers: boolean }) {
  const [pending, start] = useTransition();
  const [org, setOrg] = useState<Choice>(blank);
  const [track, setTrack] = useState(defaultTrack);
  const [stage, setStage] = useState<AppStage>("applied");
  const [on, setOn] = useState(today());
  const [referral, setReferral] = useState(false);
  const run = (fn: () => Promise<unknown>) => start(async () => void (await fn()));

  const groups: [string, App[]][] = [
    ["In progress", apps.filter((a) => ["interested", "networking", "applied", "online_test", "first_round", "final_round"].includes(a.stage))],
    ["Offers", apps.filter((a) => ["offer", "accepted", "declined"].includes(a.stage))],
    ["Closed", apps.filter((a) => ["rejected", "withdrawn"].includes(a.stage))],
  ];

  return (
    <div className="space-y-10" aria-busy={pending}>
      <form
        className="grid gap-3 border-t-2 border-ink pt-4 sm:grid-cols-2 sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          if (!org.label.trim()) return;
          run(async () => {
            await addAppAction({ orgId: org.id, orgName: org.label, trackId: track ? Number(track) : null, cycleYear, stage, on, referral });
            setOrg(blank);
            setReferral(false);
          });
        }}
      >
        <Autocomplete kinds="org" label="Firm" value={org} onChange={setOrg} placeholder="Where did you apply?" />
        <label className="block">
          <span className="label">For</span>
          <select className="field" aria-label="Goal" value={track} onChange={(e) => setTrack(e.target.value)}>
            <option value="">Not sure</option>
            {tracks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Stage</span>
          <select className="field" aria-label="Stage" value={stage} onChange={(e) => setStage(e.target.value as AppStage)}>
            {APP_STAGES.map((s) => (
              <option key={s} value={s}>
                {APP_STAGE_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Date</span>
          <input type="date" className="field" value={on} max={today()} onChange={(e) => setOn(e.target.value)} />
        </label>
        <div className="flex items-center justify-end gap-4 sm:col-span-2">
          <label className="flex items-center gap-2 text-sm whitespace-nowrap">
            <input type="checkbox" checked={referral} onChange={(e) => setReferral(e.target.checked)} className="size-4 accent-[var(--color-accent)]" /> Referral
          </label>
          <button className="btn" disabled={pending || !org.label.trim()}>
            Add
          </button>
        </div>
      </form>

      {apps.length === 0 ? <p className="empty">Nothing tracked for {cycleYear} yet. Add your first application above; it takes five seconds.</p> : null}

      {groups.map(([title, list]) =>
        list.length ? (
          <section key={title} className="space-y-2">
            <h2 className="section-head !text-xl">
              {title} <span className="tabular font-sans text-base font-normal text-ink-2">{list.length}</span>
            </h2>
            <ul>
              {list.map((a) => (
                <AppRow key={a.id} a={a} run={run} pending={pending} canRecordOffers={canRecordOffers} />
              ))}
            </ul>
          </section>
        ) : null,
      )}

      <Conversations convs={convs} apps={apps} run={run} pending={pending} />
    </div>
  );
}

function AppRow({ a, run, pending, canRecordOffers }: { a: App; run: (fn: () => Promise<unknown>) => void; pending: boolean; canRecordOffers: boolean }) {
  const next = NEXT[a.stage];
  const days = daysSince(a.stageOn);
  const [deciding, setDeciding] = useState(false);
  return (
    <li className="border-b border-rule py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="font-semibold">
            {a.orgName}
            {a.referral ? <span className="ml-2 text-xs font-normal text-accent-ink">referral</span> : null}
          </p>
          <p className="text-sm text-ink-2">
            {a.track ?? "No goal set"} · {APP_STAGE_LABELS[a.stage]}
            {days !== null ? ` · ${days === 0 ? "today" : `${days} ${days === 1 ? "day" : "days"}`}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {next ? (
            <button type="button" className="seg" disabled={pending} onClick={() => run(() => setStageAction(a.id, next))}>
              → {APP_STAGE_LABELS[next]}
            </button>
          ) : null}
          {!["rejected", "withdrawn", "accepted", "declined"].includes(a.stage) ? (
            <button type="button" className="seg" disabled={pending} onClick={() => run(() => setStageAction(a.id, "rejected"))}>
              Rejected
            </button>
          ) : null}
          {["offer", "accepted", "declined"].includes(a.stage) ? (
            <button type="button" className="seg" aria-pressed={deciding} onClick={() => setDeciding(!deciding)}>
              Decision
            </button>
          ) : null}
          <select
            className="seg"
            aria-label={`Move ${a.orgName} to a stage`}
            value=""
            onChange={(e) => {
              if (e.target.value) run(() => setStageAction(a.id, e.target.value));
            }}
          >
            <option value="">Move to…</option>
            {APP_STAGES.filter((s) => s !== a.stage).map((s) => (
              <option key={s} value={s}>
                {APP_STAGE_LABELS[s]}
              </option>
            ))}
          </select>
          <button type="button" className="seg" aria-pressed={a.referral} disabled={pending} onClick={() => run(() => updateAppAction(a.id, { referral: !a.referral }))}>
            Referral
          </button>
          <button type="button" className="text-sm text-alert underline" disabled={pending} onClick={() => run(() => deleteAppAction(a.id))} aria-label={`Delete ${a.orgName}`}>
            Delete
          </button>
        </div>
      </div>
      {deciding ? <Decision appId={a.id} run={run} canRecord={canRecordOffers && a.orgId !== null} onDone={() => setDeciding(false)} /> : null}
    </li>
  );
}

function Decision({ appId, run, canRecord, onDone }: { appId: number; run: (fn: () => Promise<unknown>) => void; canRecord: boolean; onDone: () => void }) {
  const [decision, setDecision] = useState("accepted");
  const [reasons, setReasons] = useState<string[]>([]);
  const [comp, setComp] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  if (!canRecord)
    return <p className="mt-3 text-sm text-ink-2">To record your decision, add your background on this page first, and pick the firm from the list when adding it.</p>;
  return (
    <div className="mt-3 space-y-3 border border-rule bg-card p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label">What you decided</span>
          <select className="field" value={decision} onChange={(e) => setDecision(e.target.value)}>
            {OFFER_DECISIONS.map((d) => (
              <option key={d} value={d}>
                {OFFER_DECISION_LABELS[d]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Pay band (optional)</span>
          <select className="field" value={comp} onChange={(e) => setComp(e.target.value)}>
            <option value="">Skip</option>
            {COMP_BANDS.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
        </label>
      </div>
      <div>
        <span className="label">Main reasons, up to 3</span>
        <div className="flex flex-wrap gap-2">
          {OFFER_REASONS.map((r) => {
            const on = reasons.includes(r);
            return (
              <button type="button" key={r} aria-pressed={on} className="toggle" onClick={() => setReasons(on ? reasons.filter((x) => x !== r) : reasons.length < 3 ? [...reasons, r] : reasons)}>
                {OFFER_REASON_LABELS[r]}
              </button>
            );
          })}
        </div>
      </div>
      <button
        type="button"
        className="btn"
        onClick={() =>
          run(async () => {
            const r = await recordOfferAction(appId, { decision, reasons, compBand: comp || null });
            if (r.ok) onDone();
            else setMsg(r.error ?? "Couldn't save.");
          })
        }
      >
        Save decision
      </button>
      {msg ? <p className="text-sm text-alert">{msg}</p> : null}
      <p className="note">Your decision and reasons count only in totals, so the next person deciding between offers can see why people chose.</p>
    </div>
  );
}

function Conversations({ convs, apps, run, pending }: { convs: Conv[]; apps: App[]; run: (fn: () => Promise<unknown>) => void; pending: boolean }) {
  const [org, setOrg] = useState<Choice>(blank);
  const [kind, setKind] = useState("coffee_chat");
  const [on, setOn] = useState(today());
  const [ref, setRef] = useState(false);
  const [app, setApp] = useState("");
  return (
    <section className="space-y-3">
      <h2 className="section-head !text-xl">
        Networking <span className="tabular font-sans text-base font-normal text-ink-2">{convs.length}</span>
      </h2>
      <p className="text-sm text-ink-2">Log conversations, not names: Exits never stores who you talked to.</p>
      <form
        className="grid gap-3 sm:grid-cols-2 sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await addConversationAction({ orgId: org.id, orgName: org.label, kind, on, ledToReferral: ref, applicationId: app ? Number(app) : null });
            setOrg(blank);
            setRef(false);
          });
        }}
      >
        <Autocomplete kinds="org" label="Firm" value={org} onChange={setOrg} placeholder="Who was it with?" />
        <label className="block">
          <span className="label">Kind</span>
          <select className="field" aria-label="Kind of conversation" value={kind} onChange={(e) => setKind(e.target.value)}>
            {CONVERSATION_KINDS.map((k) => (
              <option key={k} value={k}>
                {CONVERSATION_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Date</span>
          <input type="date" className="field" value={on} max={today()} onChange={(e) => setOn(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">For an application</span>
          <select className="field" aria-label="For an application" value={app} onChange={(e) => setApp(e.target.value)}>
            <option value="">None</option>
            {apps.map((a) => (
              <option key={a.id} value={a.id}>
                {a.orgName}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-center justify-end gap-4 sm:col-span-2">
          <label className="flex items-center gap-2 text-sm whitespace-nowrap">
            <input type="checkbox" checked={ref} onChange={(e) => setRef(e.target.checked)} className="size-4 accent-[var(--color-accent)]" /> Got a referral
          </label>
          <button className="btn" disabled={pending}>
            Log
          </button>
        </div>
      </form>
      {convs.length ? (
        <ul>
          {convs.slice(0, 30).map((c) => (
            <li key={c.id} className="flex items-baseline justify-between gap-4 border-b border-rule py-2 text-sm">
              <span>
                {CONVERSATION_LABELS[c.kind as keyof typeof CONVERSATION_LABELS] ?? c.kind}
                {c.orgName ? ` · ${c.orgName}` : ""} · {c.occurredOn}
                {c.ledToReferral ? <span className="ml-2 text-accent-ink">referral</span> : null}
              </span>
              <button type="button" className="text-alert underline" disabled={pending} onClick={() => run(() => deleteConversationAction(c.id))}>
                Delete
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
