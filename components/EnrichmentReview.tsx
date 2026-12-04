"use client";
// Review an enrichment export person by person. Nobody is imported unless ticked, with a consent note
// (GPA band optional). Names and profile links are shown here only to help you match people; they're never saved.
// Clubs come along as club memberships; people this export already brought in only get their clubs added (D-070).
import { useState, useTransition } from "react";
import { commitAction, proposeAction } from "@/app/admin/enrichment/actions";
import type { Decision, Proposed } from "@/lib/enrichment";
import { CIP2, GPA_BANDS, GPA_LABELS } from "@/lib/taxonomy";
import { Autocomplete, type Choice } from "./Autocomplete";

type Row = { on: boolean; consent: string; gpa: string; school: Choice; grad: string; major: string; second: string; include: number[]; fields: Record<number, string>; clubs: string[]; extra: string[]; custom: string; mode: "new" | "clubs" };
type Result = { key: number; ok: boolean; profileId?: number; clubs?: number; errors?: string[] };

const countPeople = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
/** "Import 2 people", "Add clubs for 1 person", or both. */
const buttonLabel = (fresh: number, clubsOnly: number) =>
  [fresh || !clubsOnly ? `Import ${countPeople(fresh)}` : null, clubsOnly ? `${fresh ? "add" : "Add"} clubs for ${countPeople(clubsOnly)}` : null].filter(Boolean).join(", ");

export function EnrichmentReview() {
  const [text, setText] = useState("");
  const [people, setPeople] = useState<Proposed[] | null>(null);
  const [fields, setFields] = useState<{ slug: string; name: string }[]>([]);
  const [rows, setRows] = useState<Record<number, Row>>({});
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Result[] | null>(null);
  const [pending, start] = useTransition();
  const set = (k: number, r: Partial<Row>) => setRows((all) => ({ ...all, [k]: { ...all[k], ...r } }));
  const chosen = people?.filter((p) => rows[p.key]?.on) ?? [];
  const ready = chosen.filter((p) => {
    const r = rows[p.key];
    return r.mode === "clubs" ? r.clubs.length > 0 : r.consent.trim().length >= 4 && r.gpa && r.major && r.school.id && r.grad;
  });

  const read = (t: string) =>
    start(async () => {
      setResults(null);
      const r = await proposeAction(t);
      if (!r.ok) return setError(r.error);
      setError(null);
      setPeople(r.people);
      setFields(r.fields);
      setRows(Object.fromEntries(r.people.map((p) => [p.key, { on: false, consent: "", gpa: "unknown", school: { id: p.schoolId, label: p.schoolLabel ?? "" }, grad: p.gradYear ? String(p.gradYear) : "", major: p.majorCip2 ?? "", second: p.secondMajorCip2 ?? "", include: p.jobs.filter((j) => j.include).map((j) => j.i), fields: {}, clubs: p.clubs.map((c) => c.name), extra: [], custom: "", mode: p.already ? "clubs" : "new" }])));
    });

  const commit = () =>
    start(async () => {
      const decisions: Decision[] = ready.map((p) => {
        const r = rows[p.key];
        return { key: p.key, consent: r.consent, gpaBand: r.gpa, schoolId: r.school.id, gradYear: Number(r.grad), majorCip2: r.major, secondMajorCip2: r.second || null, include: r.include, fields: r.fields, clubs: r.clubs, mode: r.mode, profileId: p.already?.profileId };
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
            {people.length} people found. Tick only people who agreed to be included and note how and when. The export has no GPAs: leave &quot;Not known&quot; unless they told you their band. Check each proposed path: jobs become positions, internships become successful recruiting attempts in the field shown (change it if it&apos;s wrong), student clubs become club memberships (joining the club&apos;s page at their school, or starting it), and volunteer and pre-college roles are left out. People already imported from an earlier upload are recognised: ticking them only adds their clubs.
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
                      {res.ok ? (
                        r.mode === "clubs" ? (
                          <>Added {res.clubs ?? 0} {res.clubs === 1 ? "club" : "clubs"} to <a className="underline" href={`/admin/records/${res.profileId}`}>record #{res.profileId}</a>.</>
                        ) : (
                          <>Imported as <a className="underline" href={`/admin/records/${res.profileId}`}>record #{res.profileId}</a>{res.clubs ? `, with ${res.clubs} ${res.clubs === 1 ? "club" : "clubs"}` : ""}.</>
                        )
                      ) : (
                        res.errors?.join(" ")
                      )}
                    </p>
                  ) : null}
                  {p.warnings.length ? <p className="mt-1 text-sm text-alert">{p.warnings.join(" ")}</p> : null}
                  {r.on && p.already ? (
                    <div className="mt-3 border border-ink p-3 text-sm" data-testid="already-imported">
                      <p>
                        Already imported as <a className="underline" href={`/admin/records/${p.already.profileId}`}>record #{p.already.profileId}</a>.
                      </p>
                      {p.already.clubItems.length ? <p className="mt-1 text-alert">On that record: {p.already.clubItems.join("; ")}. That&apos;s a club, not a job or an offer: remove it on the record page.</p> : null}
                      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
                        <label className="flex items-center gap-2"><input type="radio" className="accent-[var(--color-accent)]" checked={r.mode === "clubs"} onChange={() => set(p.key, { mode: "clubs" })} />Add their clubs to that record</label>
                        <label className="flex items-center gap-2"><input type="radio" className="accent-[var(--color-accent)]" checked={r.mode === "new"} onChange={() => set(p.key, { mode: "new" })} />It&apos;s someone else: import as a new person</label>
                      </div>
                    </div>
                  ) : null}
                  {r.on && r.mode === "new" ? (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <label className="block sm:col-span-2"><span className="label">How and when they agreed</span><input className="field" value={r.consent} placeholder="e.g. Said yes by text, Dec 2026" onChange={(e) => set(p.key, { consent: e.target.value })} /></label>
                      <label className="block"><span className="label">GPA band</span><select className="field" value={r.gpa} onChange={(e) => set(p.key, { gpa: e.target.value })}><option value="unknown">Not known</option>{GPA_BANDS.map((g) => <option key={g} value={g}>{GPA_LABELS[g]}</option>)}</select></label>
                      <label className="block"><span className="label">Graduation year</span><input className="field" type="number" value={r.grad} onChange={(e) => set(p.key, { grad: e.target.value })} /></label>
                      <div className="sm:col-span-2"><Autocomplete kinds="school" label="School" value={r.school} allowFreeText={false} onChange={(c) => set(p.key, { school: c })} /></div>
                      <label className="block sm:col-span-2"><span className="label">Major{p.majorsListed.length ? ` (listed: ${p.majorsListed.join(", ")})` : ""}</span><select className="field" value={r.major} onChange={(e) => set(p.key, { major: e.target.value })}><option value="">Pick one</option>{Object.entries(CIP2).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>
                      <label className="block sm:col-span-2"><span className="label">Second major (optional)</span><select className="field" value={r.second} onChange={(e) => set(p.key, { second: e.target.value })}><option value="">None</option>{Object.entries(CIP2).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>
                    </div>
                  ) : (
                    r.on ? null : (
                      <p className="mt-1 text-sm text-ink-2">
                        {[p.schoolLabel, p.gradYear].filter(Boolean).join(", ")} · {p.jobs.filter((j) => j.include).length} {p.jobs.filter((j) => j.include).length === 1 ? "item" : "items"} proposed
                        {p.clubs.length ? ` · ${p.clubs.length} ${p.clubs.length === 1 ? "club" : "clubs"}` : ""}
                        {p.already ? ` · already imported as record #${p.already.profileId}` : ""}
                      </p>
                    )
                  )}
                  {r.on && r.mode === "new" ? (
                    <ul className="mt-3 text-sm">
                      {p.jobs.map((j) => (
                        <li key={j.i} className="flex items-baseline gap-3 border-b border-rule py-1.5">
                          <input type="checkbox" aria-label={`Include ${j.title} at ${j.org}`} className="size-4 accent-[var(--color-accent)]" checked={r.include.includes(j.i)} onChange={(e) => set(p.key, { include: e.target.checked ? [...r.include, j.i] : r.include.filter((x) => x !== j.i) })} />
                          <span className="min-w-0 flex-1">{j.title} · {j.org} · {j.start}{j.end ? `–${j.end}` : "–now"}</span>
                          {j.kind === "internship" && r.include.includes(j.i) ? (
                            <select aria-label={`Field for ${j.title} at ${j.org}`} className="field !min-h-8 !w-auto !py-1 text-xs" value={r.fields[j.i] ?? j.trackSlug ?? ""} onChange={(e) => set(p.key, { fields: { ...r.fields, [j.i]: e.target.value } })}>
                              <option value="">Pick a field</option>
                              {fields.map((f) => <option key={f.slug} value={f.slug}>{f.name}</option>)}
                            </select>
                          ) : null}
                          <span className={`shrink-0 text-xs ${j.include ? "text-accent-ink" : "text-ink-2"}`}>{j.note}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {r.on ? (
                    <div className="mt-3 text-sm" data-testid="import-clubs">
                      <p className="label">Clubs</p>
                      <ul>
                        {[...p.clubs, ...r.extra.map((name) => ({ name, roles: [] as string[], match: null, typed: true }))].map((c) => (
                          <li key={c.name} className="flex items-baseline gap-3 border-b border-rule py-1.5">
                            <input type="checkbox" aria-label={`Add ${c.name}`} className="size-4 accent-[var(--color-accent)]" checked={r.clubs.includes(c.name)} onChange={(e) => set(p.key, { clubs: e.target.checked ? [...r.clubs, c.name] : r.clubs.filter((x) => x !== c.name) })} />
                            <span className="min-w-0 flex-1">{c.name}{c.roles.length ? <span className="text-ink-2"> · {c.roles.join(", ")}</span> : null}</span>
                            <span className="shrink-0 text-xs text-ink-2">
                              {c.match ? <a className="underline" href={`/clubs/${c.match.slug}`} target="_blank" rel="noreferrer">has a page: joins it</a> : "typed" in c ? "joins it if it has a page, else starts one" : `new page${p.schoolLabel ? ` at ${p.schoolLabel}` : ""}`}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {p.clubs.length || r.extra.length ? null : <p className="py-1.5 text-ink-2">No clubs found in their history.</p>}
                      <div className="mt-2 flex flex-wrap gap-2">
                        <input className="field !min-h-9 max-w-xs !py-1.5 text-sm" placeholder="Add another club" aria-label="Add another club" value={r.custom} onChange={(e) => set(p.key, { custom: e.target.value })} />
                        <button
                          type="button"
                          className="btn-quiet border border-rule !min-h-9 text-sm no-underline"
                          disabled={r.custom.trim().length < 2}
                          onClick={() => {
                            const name = r.custom.trim().replace(/\s+/g, " ").slice(0, 80);
                            if (![...p.clubs.map((c) => c.name), ...r.extra].includes(name)) set(p.key, { extra: [...r.extra, name], clubs: [...r.clubs, name], custom: "" });
                          }}
                        >
                          Add
                        </button>
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
          <div className="sticky bottom-0 flex flex-wrap items-center gap-4 border-t-2 border-ink bg-paper py-4">
            <button type="button" className="btn" disabled={pending || ready.length === 0} onClick={commit}>
              {pending ? "Saving…" : buttonLabel(ready.filter((p) => rows[p.key].mode === "new").length, ready.filter((p) => rows[p.key].mode === "clubs").length)}
            </button>
            <span className="text-sm text-ink-2">{chosen.length} ticked; {chosen.length - ready.length} still need a consent note, GPA band, school, year or major (or, for people already imported, a club).</span>
          </div>
        </>
      ) : null}
    </div>
  );
}
