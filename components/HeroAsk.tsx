"use client";
// The homepage question (D-060): three things in your own words, answered on the next page by people who
// started where you are. A GET form to Career Twins; nothing typed is stored.
import { useState } from "react";
import { Autocomplete, type Choice } from "./Autocomplete";
import { MajorInput, TrackInput } from "./FreeFields";

export function HeroAsk({ tracks }: { tracks: { id: number; name: string; slug: string }[] }) {
  const [school, setSchool] = useState<Choice>({ id: null, label: "" });
  return (
    <form method="get" action="/twins" className="grid gap-4 border-t-2 border-ink pt-5 sm:grid-cols-3" aria-label="Find people like you">
      <Autocomplete kinds="school" label="Your school" value={school} onChange={setSchool} name="school" allowFreeText={false} placeholder="Start typing" />
      <MajorInput name="major" value="" label="Your major" placeholder="e.g. economics" />
      <TrackInput tracks={tracks} name="track" value="" label="What you're going for" placeholder="e.g. banking, PE, law" optional />
      <input type="hidden" name="gm" value="any" />
      <div className="sm:col-span-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <button className="btn">Show me people like me</button>
        <span className="text-sm text-ink-2">Ten seconds. Nothing you type is stored.</span>
      </div>
    </form>
  );
}
