"use client";
// Plan B Radar inputs. A GET form: the result URL can be bookmarked. Nothing typed is stored.
import { useState } from "react";
import { Autocomplete, type Choice } from "./Autocomplete";
import { GPA_BANDS, GPA_LABELS, INTERESTS } from "@/lib/taxonomy";

export function RadarForm({ tracks, d }: { tracks: { id: number; name: string }[]; d: { track: string; outcome: string; gpa: string; school: Choice; interests: string[] } }) {
  const [school, setSchool] = useState<Choice>(d.school);
  const [interests, setInterests] = useState<string[]>(d.interests);
  return (
    <form method="get" action="/plan-b" className="space-y-5 border-t-2 border-ink pt-4">
      <label className="block">
        <span className="label">What you went for</span>
        <select name="track" defaultValue={d.track} className="field" required>
          <option value="">Choose…</option>
          {tracks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="label">How it went</span>
        <select name="outcome" defaultValue={d.outcome} className="field">
          <option value="no_offer">No offer</option>
          <option value="unsure">Still in it, planning ahead</option>
          <option value="offer_declined">Got an offer but want options</option>
        </select>
      </label>
      <Autocomplete kinds="school" label="School (optional)" value={school} onChange={setSchool} name="school" allowFreeText={false} placeholder="Start typing your school" />
      <label className="block">
        <span className="label">GPA band</span>
        <select name="gpa" defaultValue={d.gpa} className="field">
          {GPA_BANDS.map((g) => (
            <option key={g} value={g}>
              {GPA_LABELS[g]}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="mx-0 border-0 p-0">
        <legend className="label">What you enjoy, up to 5</legend>
        <div className="flex flex-wrap gap-2">
          {INTERESTS.map((i) => {
            const on = interests.includes(i);
            return (
              <button type="button" key={i} aria-pressed={on} className="toggle" onClick={() => setInterests(on ? interests.filter((x) => x !== i) : interests.length < 5 ? [...interests, i] : interests)}>
                {i.replace("-", " ")}
              </button>
            );
          })}
        </div>
        <input type="hidden" name="interests" value={interests.join(",")} />
      </fieldset>
      <button className="btn w-full">Show my Plan B options</button>
      <p className="note">Nothing you enter here is stored.</p>
    </form>
  );
}
