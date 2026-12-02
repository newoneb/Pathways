"use client";
// F5 inputs. A plain GET form (results render on the server and the URL is shareable).
import { useState } from "react";
import { Autocomplete, type Choice } from "./Autocomplete";
import { CIP2, GPA_BANDS, GPA_LABELS, INTERESTS } from "@/lib/taxonomy";

export type MatchDefaults = { school: Choice; major: string; gpa: string; interests: string[]; year: number; track: string };

export function MatchForm({ defaults, tracks }: { defaults: MatchDefaults; tracks: { slug: string; name: string }[] }) {
  const [school, setSchool] = useState<Choice>(defaults.school);
  const [interests, setInterests] = useState<string[]>(defaults.interests);
  return (
    <form method="get" action="/match" className="space-y-5 border-t-2 border-ink pt-4">
      <h2 className="font-sans text-base font-semibold">Your profile</h2>
      <Autocomplete kinds="school" label="School" value={school} onChange={setSchool} name="school" allowFreeText={false} placeholder="Start typing your school" />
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
      <div className="grid grid-cols-2 gap-4">
        <label className="block">
          <span className="label">GPA band</span>
          <select name="gpa" defaultValue={defaults.gpa} className="field" required>
            {GPA_BANDS.map((g) => (
              <option key={g} value={g}>
                {GPA_LABELS[g]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Graduation year</span>
          <input name="year" type="number" inputMode="numeric" min={1980} max={2035} defaultValue={defaults.year} className="field tabular" />
        </label>
      </div>
      <label className="block">
        <span className="label">What you&apos;re aiming for</span>
        <select name="track" defaultValue={defaults.track} className="field">
          <option value="">Anything: where people like me go</option>
          {tracks.map((t) => (
            <option key={t.slug} value={t.slug}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <fieldset>
        <legend className="label">Interests, up to 5</legend>
        <div className="flex flex-wrap gap-2">
          {INTERESTS.map((i) => {
            const on = interests.includes(i);
            return (
              <button
                type="button"
                key={i}
                aria-pressed={on}
                onClick={() => setInterests(on ? interests.filter((x) => x !== i) : interests.length < 5 ? [...interests, i] : interests)}
                className="toggle"
              >
                {i.replace("-", " ")}
              </button>
            );
          })}
        </div>
        <input type="hidden" name="interests" value={interests.join(",")} />
      </fieldset>
      <button className="btn w-full">Show outcomes</button>
    </form>
  );
}
