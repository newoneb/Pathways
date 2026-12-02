"use client";
// Career Twins inputs and matching criteria. A plain GET form: results render on the server and the URL
// is the shareable report. Nothing typed here is stored.
import { useState } from "react";
import { Autocomplete, type Choice } from "./Autocomplete";
import { CIP2, GPA_BANDS, GPA_LABELS, ORG_TYPES, ORG_TYPE_LABELS } from "@/lib/taxonomy";

export type TwinsDefaults = {
  school: Choice; major: string; gpa: string; track: string; first: string;
  sm: "exact" | "tier" | "any"; gm: "exact" | "near" | "any"; um: boolean; ut: boolean; uf: boolean;
};

function Radios({ name, value, options, onChange }: { name: string; value: string; options: [string, string][]; onChange?: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(([v, label]) => (
        <label key={v} className="choice !py-1.5 text-sm">
          <input type="radio" name={name} value={v} defaultChecked={value === v} onChange={() => onChange?.(v)} className="accent-[var(--color-accent)]" />
          {label}
        </label>
      ))}
    </div>
  );
}

export function TwinsForm({ defaults, tracks, compact = false }: { defaults: TwinsDefaults; tracks: { id: number; name: string }[]; compact?: boolean }) {
  const [school, setSchool] = useState<Choice>(defaults.school);
  return (
    <form method="get" action="/twins" className="space-y-5 border-t-2 border-ink pt-4">
      {!compact ? <h2 className="font-sans text-base font-semibold">Where you're starting from</h2> : null}
      <Autocomplete kinds="school" label="School" value={school} onChange={setSchool} name="school" allowFreeText={false} placeholder="Start typing your school" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
        <label className="block">
          <span className="label">Major</span>
          <select name="major" defaultValue={defaults.major} className="field">
            {Object.entries(CIP2).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">GPA band</span>
          <select name="gpa" defaultValue={defaults.gpa} className="field">
            {GPA_BANDS.map((g) => (
              <option key={g} value={g}>
                {GPA_LABELS[g]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block">
        <span className="label">What you're aiming for</span>
        <select name="track" defaultValue={defaults.track} className="field">
          <option value="">Not sure yet</option>
          {tracks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      {!compact ? (
        <label className="block">
          <span className="label">First job or internship, if any (optional)</span>
          <select name="first" defaultValue={defaults.first} className="field">
            <option value="">None yet</option>
            {ORG_TYPES.filter((t) => t !== "school").map((t) => (
              <option key={t} value={t}>
                {ORG_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {!compact ? (
        <fieldset className="mx-0 space-y-3 border-0 border-t border-solid border-rule p-0 pt-4">
          <legend className="sr-only">How closely to match</legend>
          <p aria-hidden className="font-semibold">
            How closely to match
          </p>
          <div>
            <span className="label">School</span>
            <Radios name="sm" value={defaults.sm} options={[["exact", "Same school"], ["tier", "Similar schools"], ["any", "Any"]]} />
          </div>
          <div>
            <span className="label">GPA</span>
            <Radios name="gm" value={defaults.gm} options={[["exact", "Same band"], ["near", "Within one band"], ["any", "Any"]]} />
          </div>
          <div className="space-y-2">
            <Check name="um" on={defaults.um} label="Same major" />
            <Check name="ut" on={defaults.ut} label="Same goal" />
            <Check name="uf" on={defaults.uf} label="Same kind of first employer" onValue="1" />
          </div>
        </fieldset>
      ) : (
        <>
          <input type="hidden" name="sm" value="tier" />
          <input type="hidden" name="gm" value="near" />
        </>
      )}
      <button className="btn w-full">{compact ? "Find my career twins" : "Show my career twins"}</button>
      <p className="note">Nothing you enter here is stored.</p>
    </form>
  );
}

/** A checkbox that sends "0" when unticked (so the default-on criteria can be turned off in the URL). */
function Check({ name, on, label, onValue }: { name: string; on: boolean; label: string; onValue?: string }) {
  const [checked, setChecked] = useState(on);
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="h-4 w-4 accent-[var(--color-accent)]" />
      {label}
      {onValue ? (checked ? <input type="hidden" name={name} value={onValue} /> : null) : !checked ? <input type="hidden" name={name} value="0" /> : null}
    </label>
  );
}
