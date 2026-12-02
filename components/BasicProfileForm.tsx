"use client";
// Thirty-second background for tracker users: enough to benchmark them and count their tracker data.
import { useState } from "react";
import { basicProfileAction } from "@/app/tracker/actions";
import { Autocomplete, type Choice } from "./Autocomplete";
import { CIP2, DEGREE_LEVELS, GPA_BANDS, GPA_LABELS } from "@/lib/taxonomy";

export function BasicProfileForm() {
  const [school, setSchool] = useState<Choice>({ id: null, label: "" });
  const year = new Date().getFullYear();
  return (
    <form action={basicProfileAction} className="grid max-w-3xl gap-4 border-t-2 border-ink pt-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Autocomplete kinds="school" label="School" value={school} onChange={setSchool} name="school" allowFreeText={false} placeholder="Start typing your school" />
      </div>
      <label className="block"><span className="label">Graduation year</span><input name="gradYear" type="number" defaultValue={year + 1} className="field" required /></label>
      <label className="block"><span className="label">Degree</span><select name="degreeLevel" defaultValue="bachelors" className="field">{DEGREE_LEVELS.map((d) => <option key={d}>{d}</option>)}</select></label>
      <label className="block"><span className="label">Major</span><select name="major" defaultValue="45" className="field">{Object.entries(CIP2).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>
      <label className="block"><span className="label">GPA band</span><select name="gpa" defaultValue="3.4-3.69" className="field">{GPA_BANDS.map((g) => <option key={g} value={g}>{GPA_LABELS[g]}</option>)}</select></label>
      <label className="choice sm:col-span-2"><input type="checkbox" name="attest" required className="size-4 accent-[#0d6b4e]" /> I&apos;m 18 or older, or enrolled in college. My tracker data may count, anonymously and only in totals, toward benchmarks for others.</label>
      <div className="sm:col-span-2"><button className="btn">Save and start tracking</button></div>
    </form>
  );
}
