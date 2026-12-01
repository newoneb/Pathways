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
    <form method="get" action="/match" className="space-y-4 rounded-lg border border-rule bg-card p-4">
      <Autocomplete kinds="school" label="School" value={school} onChange={setSchool} name="school" allowFreeText={false} placeholder="Start typing your school" />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="font-medium">Major</span>
          <select name="major" defaultValue={defaults.major} className="mt-1 w-full rounded-md border border-rule bg-card px-2 py-2">
            {Object.entries(CIP2).map(([code, name]) => (
              <option key={code} value={code}>{name}</option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="font-medium">GPA band</span>
          <select name="gpa" defaultValue={defaults.gpa} className="mt-1 w-full rounded-md border border-rule bg-card px-2 py-2" required>
            {GPA_BANDS.map((g) => (
              <option key={g} value={g}>{GPA_LABELS[g]}</option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="font-medium">Graduation year</span>
          <input name="year" type="number" min={1980} max={2035} defaultValue={defaults.year} className="mt-1 w-full rounded-md border border-rule bg-card px-2 py-2" />
        </label>
        <label className="block text-sm">
          <span className="font-medium">What you&apos;re aiming for</span>
          <select name="track" defaultValue={defaults.track} className="mt-1 w-full rounded-md border border-rule bg-card px-2 py-2">
            <option value="">Anything: show where people like me go</option>
            {tracks.map((t) => (
              <option key={t.slug} value={t.slug}>{t.name}</option>
            ))}
          </select>
        </label>
      </div>
      <fieldset>
        <legend className="text-sm font-medium">Interests (up to 5)</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {INTERESTS.map((i) => {
            const on = interests.includes(i);
            return (
              <button
                type="button"
                key={i}
                aria-pressed={on}
                onClick={() => setInterests(on ? interests.filter((x) => x !== i) : interests.length < 5 ? [...interests, i] : interests)}
                className={`rounded-full border px-3 py-1 text-sm ${on ? "border-accent bg-accent text-white" : "border-rule bg-card"}`}
              >
                {i.replace("-", " ")}
              </button>
            );
          })}
        </div>
        <input type="hidden" name="interests" value={interests.join(",")} />
      </fieldset>
      <button className="w-full rounded-md bg-accent px-4 py-2 font-medium text-white sm:w-auto">Show outcomes</button>
    </form>
  );
}
