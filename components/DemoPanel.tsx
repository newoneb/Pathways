"use client";
// Admin controls for the demo cohort (D-074). Loading runs one school per request with a progress line;
// showing or hiding rebuilds the numbers; deleting removes every made-up person in batches. A load that
// stopped early can be finished: each school loads whole or not at all, and finishing skips loaded ones (D-075).
import { useState } from "react";

type Status = { people: number; mode: boolean; inNumbers: boolean; schools: number; schoolsAvailable: number; schoolsLoaded: number };
const SIZES = [
  { per: 100, note: "5,000 people" },
  { per: 200, note: "10,000 people (suggested)" },
  { per: 500, note: "25,000 people: the hourly update takes about twice as long as at 200 and can come close to Netlify's time limit" },
];

async function call(body: Record<string, unknown>) {
  const res = await fetch("/api/admin/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) throw new Error(data?.error ?? (res.status === 504 ? "The server took too long. Try again; if it keeps happening, use a smaller size." : `Request failed (${res.status}).`));
  return data;
}

export function DemoPanel({ initial }: { initial: Status }) {
  const [status, setStatus] = useState(initial);
  const [per, setPer] = useState(200);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStatus(await call({ action: "status" }).catch(() => status));
      setBusy(null);
    }
  };
  // onlyMissing: finish a load that stopped early. Each school is tried twice before the load stops.
  const load = (onlyMissing: boolean) =>
    run("Loading", async () => {
      let step: number | null = 0;
      while (step !== null) {
        setBusy(`Loading school ${step + 1} of ${status.schools}…`);
        const body: Record<string, unknown> = { action: "load", step, perSchool: per, onlyMissing };
        const at: number = step;
        const res: { next: number | null } = await call(body).catch(() => call(body)).catch((e: Error) => {
          throw new Error(`Stopped at school ${at + 1} of ${status.schools}. ${e.message} Use "Finish loading" to carry on from there.`);
        });
        step = res.next;
      }
      setBusy("Rebuilding the numbers with demo data…");
      await call({ action: "show" });
    });
  const partial = status.people > 0 && status.schoolsLoaded < status.schoolsAvailable;
  const remove = () =>
    run("Deleting", async () => {
      let left = Infinity;
      while (left > 0) {
        left = (await call({ action: "delete" })).remaining;
        setBusy(`Deleting… ${left.toLocaleString()} left`);
      }
      setBusy("Rebuilding the numbers without demo data…");
      await call({ action: "hide" });
    });

  return (
    <div className="space-y-4 text-sm">
      <p className="max-w-3xl text-ink-2">
        Made-up students at 50 top U.S. universities across 20 common career paths, each with a recruiting attempt that worked or didn&apos;t and the moves that followed, so
        every page can be tried at full size. While they&apos;re in the numbers, every page says so in a band at the top and card images carry a &ldquo;Demo data&rdquo; tag.
        They never count in the milestones.
      </p>
      <dl className="grid max-w-xl grid-cols-2 gap-y-1">
        <dt className="text-ink-2">Made-up people loaded</dt>
        <dd className="tabular" data-testid="demo-count">{status.people.toLocaleString()}</dd>
        <dt className="text-ink-2">Universities loaded</dt>
        <dd className="tabular" data-testid="demo-schools">
          {status.schoolsLoaded} of {status.schoolsAvailable}
          {status.schoolsAvailable < status.schools ? ` (${status.schools - status.schoolsAvailable} not in this database's school list)` : ""}
        </dd>
        <dt className="text-ink-2">In the public numbers</dt>
        <dd data-testid="demo-in-numbers">{status.inNumbers ? "Yes, with the demo band on every page" : "No"}</dd>
      </dl>
      {status.people === 0 ? (
        <fieldset className="space-y-1">
          <legend className="label">How many per university</legend>
          {SIZES.map((s) => (
            <label key={s.per} className="flex items-start gap-2">
              <input type="radio" name="demo-size" className="mt-1 accent-ink" checked={per === s.per} onChange={() => setPer(s.per)} />
              <span>
                {s.per} per university, {s.note}
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}
      <div className="flex flex-wrap gap-3">
        {status.people === 0 ? (
          <button className="btn" disabled={Boolean(busy)} onClick={() => load(false)}>
            Load demo data and show it
          </button>
        ) : (
          <>
            {partial ? (
              <button className="btn" disabled={Boolean(busy)} onClick={() => load(true)}>
                Finish loading ({status.schoolsAvailable - status.schoolsLoaded} universities left)
              </button>
            ) : null}
            <button className="btn" disabled={Boolean(busy)} onClick={() => run("Updating", async () => void (await call({ action: status.inNumbers ? "hide" : "show" })))}>
              {status.inNumbers ? "Take demo data out of the numbers" : "Put demo data in the numbers"}
            </button>
            <button className="btn bg-alert hover:bg-[#8d2f16]" disabled={Boolean(busy)} onClick={remove}>
              Delete all demo data
            </button>
          </>
        )}
      </div>
      {busy ? <p role="status">{busy}</p> : null}
      {error ? (
        <p className="border border-alert bg-alert-tint p-3 text-alert" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
