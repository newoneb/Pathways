"use client";
// Free-text fields (D-059): type a goal or a major in your own words. A suggestion list helps, and a line
// underneath says where it's filed ("PE at a big fund" → Private Equity). Nothing is a fixed dropdown.
import { useId, useMemo, useState } from "react";
import { majorSuggestions, majorToCip } from "@/lib/majors";
import { CIP2 } from "@/lib/taxonomy";
import { matchTrack, type TrackOption } from "@/lib/track-match";

type Track = { id: number; name: string; slug?: string };

/** A goal / career path. Emits the matched path's id (as a string, "" when none). */
export function TrackInput({
  tracks, value, onChange, label, name, placeholder = "e.g. investment banking, PE, consulting", optional = false,
}: {
  tracks: Track[]; value: string; onChange?: (id: string) => void; label: string; name?: string; placeholder?: string; optional?: boolean;
}) {
  const listId = useId();
  const options: TrackOption[] = useMemo(() => tracks.map((t) => ({ id: t.id, name: t.name, slug: t.slug ?? "" })), [tracks]);
  const initial = options.find((t) => String(t.id) === value)?.name ?? "";
  const [text, setText] = useState(initial);
  const match = matchTrack(text, options);
  const id = match ? String(match.id) : "";
  return (
    <div>
      <label className="block">
        <span className="label">{label}</span>
        <input
          className="field"
          list={listId}
          value={text}
          placeholder={placeholder}
          onChange={(e) => {
            setText(e.target.value);
            const m = matchTrack(e.target.value, options);
            onChange?.(m ? String(m.id) : "");
          }}
        />
      </label>
      <datalist id={listId}>{options.map((t) => <option key={t.id} value={t.name} />)}</datalist>
      {name ? <input type="hidden" name={name} value={id} /> : null}
      <p className="mt-1 min-h-5 text-sm text-ink-2" aria-live="polite">
        {text.trim() ? (match ? <>Filed under <strong className="font-semibold text-ink">{match.name}</strong></> : "Not sure where that goes: pick the closest from the list.") : optional ? "Optional: leave blank if you're not sure yet." : ""}
      </p>
    </div>
  );
}

/** A major in your own words. Emits the CIP family code ("" when none matched). */
export function MajorInput({ value, onChange, label = "Major", name, placeholder = "e.g. economics, CS, art history" }: { value: string; onChange?: (cip: string) => void; label?: string; name?: string; placeholder?: string }) {
  const listId = useId();
  const [text, setText] = useState(value && CIP2[value] ? CIP2[value] : "");
  const cip = majorToCip(text) ?? "";
  const suggestions = majorSuggestions(text, 12);
  return (
    <div>
      <label className="block">
        <span className="label">{label}</span>
        <input
          className="field"
          list={listId}
          value={text}
          placeholder={placeholder}
          onChange={(e) => {
            setText(e.target.value);
            onChange?.(majorToCip(e.target.value) ?? "");
          }}
        />
      </label>
      <datalist id={listId}>{suggestions.map((s) => <option key={s.label} value={s.label} />)}</datalist>
      {name ? <input type="hidden" name={name} value={cip} /> : null}
      <p className="mt-1 min-h-5 text-sm text-ink-2" aria-live="polite">
        {text.trim() ? (cip ? <>Filed under <strong className="font-semibold text-ink">{CIP2[cip]}</strong></> : "Keep typing, or pick from the list.") : ""}
      </p>
    </div>
  );
}
