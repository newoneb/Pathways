"use client";
// CSV import: paste or choose a file, check every row, then import the rows that pass.
import { useState, useTransition } from "react";
import type { ImportRow } from "@/lib/records";

type Preview = Omit<ImportRow, "input">;

export function ImportForm({ preview, commit, template }: { preview: (text: string) => Promise<Preview[]>; commit: (text: string) => Promise<{ imported: number; ids: number[] }>; template: string }) {
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Preview[] | null>(null);
  const [result, setResult] = useState<{ imported: number; ids: number[] } | null>(null);
  const [pending, start] = useTransition();
  const good = rows?.filter((r) => r.ok).length ?? 0;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <a className="btn-quiet border border-rule no-underline" href={`data:text/csv;charset=utf-8,${encodeURIComponent(template)}`} download="aheadways-import-template.csv">
          Download the template
        </a>
        <label className="btn-quiet cursor-pointer border border-rule no-underline">
          Choose a CSV file
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setText(await f.text()); setRows(null); setResult(null); } }} />
        </label>
      </div>
      <label className="block">
        <span className="label">Or paste CSV here (first line is the header)</span>
        <textarea className="field min-h-48 font-mono text-xs" value={text} onChange={(e) => { setText(e.target.value); setRows(null); setResult(null); }} />
      </label>
      <button type="button" className="btn" disabled={!text.trim() || pending} onClick={() => start(async () => setRows(await preview(text)))}>
        {pending && !rows ? "Checking…" : "Check rows"}
      </button>
      {rows ? (
        <div className="space-y-4">
          <p className="font-semibold">{good} of {rows.length} rows ready to import.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-ink text-left text-ink-2"><th className="py-2 pr-3 font-normal">Line</th><th className="py-2 pr-3 font-normal">Person</th><th className="py-2 font-normal">Result</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.line} className="border-b border-rule align-top">
                    <td className="tabular py-2 pr-3">{r.line}</td>
                    <td className="py-2 pr-3">{r.summary}</td>
                    <td className="py-2">
                      {r.ok ? <span className="text-accent-ink">Ready{r.verified ? " (evidence-verified)" : ""}</span> : null}
                      {r.duplicateOf ? <span className="text-alert">Possible duplicate of <a className="underline" href={`/admin/records/${r.duplicateOf}`}>record #{r.duplicateOf}</a></span> : null}
                      {r.errors.map((e) => <span key={e} className="block text-alert">{e}</span>)}
                      {r.warnings.map((w) => <span key={w} className="block text-ink-2">{w}</span>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {good > 0 && !result ? (
            <button type="button" className="btn" disabled={pending} onClick={() => start(async () => setResult(await commit(text)))}>
              {pending ? "Importing…" : `Import ${good} ${good === 1 ? "row" : "rows"}`}
            </button>
          ) : null}
          {result ? <p className="lock" role="status">Imported {result.imported} records. They count after the next recompute. <a className="underline" href="/admin/records?status=approved">See records</a></p> : null}
        </div>
      ) : null}
    </div>
  );
}
