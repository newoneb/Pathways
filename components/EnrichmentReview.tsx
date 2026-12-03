"use client";
// Review an enrichment export person by person. Nobody is imported unless ticked, with a consent note
// and a GPA band. Names and profile links are shown here only to help you match people; they're never saved.
import { useState, useTransition } from "react";
import { commitAction, proposeAction } from "@/app/admin/enrichment/actions";
import type { Decision, Proposed } from "@/lib/enrichment";
import { CIP2, GPA_BANDS, GPA_LABELS } from "@/lib/taxonomy";
import { Autocomplete, type Choice } from "./Autocomplete";

type Row = { on: boolean; consent: string; gpa: string; school: Choice; grad: string; major: string; include: number[] };
type Result = { key: number; ok: boolean; profileId?: number; errors?: string[] };

export function EnrichmentReview() {
  const [text, setText] = useState("");
  const [people, setPeople] = useState<Proposed[] | null>(null);
  const [rows, setRows] = useState<Record<number, Row>>({});
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Result[] | null>(null);
  const [pending, start] = useTransition();
  const set = (k: number, r: Partial<Row>) => setRows((all) => ({ ...all, [k]: { ...all[k], ...r } }));
  const chosen = people?.filter((p) => rows[p.key]?.on) ?? [];
  const ready = chosen.filter((p) => rows[p.key].consent.trim().length >= 4 && rows[p.key].gpa && rows[p.key].major && rows[p.key].school.id && rows[p.key].grad);

  const read = (t: string) =>
    start(async () => {
      setResults(null);
      const r = await proposeAction(t);
      if (!r.ok) return setError(r.error);
      setError(null);
      setPeople(r.people);
      setRows(Object.fromEntries(r.people.map((p) => [p.key, { on: false, consent: "", gpa: "unknown", school: { id: p.schoolId, label: p.schoolLabel ?? "" }, grad: p.gradYear ? String(p.gradYear) : "", major: p.majorCip2 ?? "", include: p.jobs.filter((j) => j.include).map((j) => j.i) }])));
    });

  const commit = () =>
    start(async () => {
      const decisions: Decision[] = ready.map((p) => {
        const r = rows[p.key];
        return { key: p.key, consent: r.consent, gpaBand: r.gpa, schoolId: r.school.id, gradYear: Number(r.grad), majorCip2: r.major, include: r.include };
      });
      setResults(await commitAction(text, decisions));
    });

  return (
    <div className="space-y-6">
      <label className="btn-quiet inline-flex cursor-pointer border border-rule no-underline">
        Choose the JSON file
        <input type="file" accept=".json,application/json" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { const t = await f.text(); setText(t); read(t); } }} />
      </label>
      {pending && !people ? <p>Reading…</p> : null}
      {error ? <p className="text-alert" role="alert">{error}</p> : null}

      {people ? (
        <>
          <p className="max-w-[70ch] text-ink-2">
            {people.length} people found. Tick only people who agreed to be included, note how and when, and pick their GPA band (ask them; it isn&apos;t in the export). Check each proposed path: jobs become positions, internships become successful recruiting attempts, club roles are left out.
          </p>
          <ol className="space-y-6">
            {people.map((p) => {
              const r = rows[p.key];
              const res = results?.find((x) => x.key === p.key);
              return (
                <li key={p.key} className={`border-t-2 pt-3 ${r.on ? "border-ink" : "border-rule"}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <label className="flex items-center gap-3 font-semibold">
                      <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={r.on} onChange={(e) => set(p.key, { on: e.target.checked })} />
                      {p.name}
                    </label>
                    {p.url ? <a href={p.url} target="_blank" rel="noreferrer" className="text-sm text-ink-2 underline">Profile</a> : null}
                  </div>
                  {res ? (
                    <p className={`mt-2 text-sm ${res.ok ? "text-accent-ink" : "text-alert"}`}>
                      {res.ok ? <>Imported as <a className="underline" href={`/admin/records/${res.profileId}`}>record #{res.profileId}</a>.</> : res.errors?.join(" ")}
                    </p>
                  ) : null}
                  {p.warnings.length ? <p className="mt-1 text-sm text-alert">{p.warnings.join(" ")}</p> : null}
                  {r.on ? (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <label className="block sm:col-span-2"><span className="label">How and when they agreed</span><input className="field" value={r.consent} placeholder="e.g. Said yes by text, Dec 2026" onChange={(e) => set(p.key, { consent: e.target.value })} /></label>
                      <label className="block"><span className="label">GPA band</span><select className="field" value={r.gpa} onChange={(e) => set(p.key, { gpa: e.target.value })}><option value="unknown">Not known</option>{GPA_BANDS.map((g) => <option key={g} value={g}>{GPA_LABELS[g]}</option>)}</select></label>
                      <label className="block"><span className="label">Graduation year</span><input className="field" type="number" value={r.grad} onChange={(e) => set(p.key, { grad: e.target.value })} /></label>
                      <div className="sm:col-span-2"><Autocomplete kinds="school" label="School" value={r.school} allowFreeText={false} onChange={(c) => set(p.key, { school: c })} /></div>
                      <label className="block sm:col-span-2"><span className="label">Major{p.majorRaw ? ` (listed: ${p.majorRaw})` : ""}</span><select className="field" value={r.major} onChange={(e) => set(p.key, { major: e.target.value })}><option value="">Pick one</option>{Object.entries(CIP2).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>
                    </div>
                  ) : (
                    <p className="mt-1 text-sm text-ink-2">{[p.schoolLabel, p.gradYear].filter(Boolean).join(", ")} · {p.jobs.filter((j) => j.include).length} items proposed</p>
                  )}
                  {r.on ? (
                    <ul className="mt-3 text-sm">
                      {p.jobs.map((j) => (
                        <li key={j.i} className="flex items-baseline gap-3 border-b border-rule py-1.5">
                          <input type="checkbox" aria-label={`Include ${j.title} at ${j.org}`} className="size-4 accent-[var(--color-accent)]" checked={r.include.includes(j.i)} onChange={(e) => set(p.key, { include: e.target.checked ? [...r.include, j.i] : r.include.filter((x) => x !== j.i) })} />
                          <span className="min-w-0 flex-1">{j.title} · {j.org} · {j.start}{j.end ? `–${j.end}` : "–now"}</span>
                          <span className={`shrink-0 text-xs ${j.include ? "text-accent-ink" : "text-ink-2"}`}>{j.note}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ol>
          <div className="sticky bottom-0 flex flex-wrap items-center gap-4 border-t-2 border-ink bg-paper py-4">
            <button type="button" className="btn" disabled={pending || ready.length === 0} onClick={commit}>
              {pending ? "Importing…" : `Import ${ready.length} ${ready.length === 1 ? "person" : "people"}`}
            </button>
            <span className="text-sm text-ink-2">{chosen.length} ticked; {chosen.length - ready.length} still need a consent note, GPA band, school, year or major.</span>
          </div>
        </>
      ) : null}
    </div>
  );
}
