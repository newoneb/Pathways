"use client";
// Pick 2–4 employers, roles or industries plus a long-term goal; the result URL is the shareable comparison.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Autocomplete, type Choice } from "./Autocomplete";
import { ORG_TYPES, ORG_TYPE_LABELS } from "@/lib/taxonomy";

type Picked = { key: string; label: string };
const blank: Choice = { id: null, label: "" };

export function CompareForm({ initial, goal, tracks }: { initial: Picked[]; goal: string; tracks: { slug: string; name: string }[] }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Picked[]>(initial);
  const [org, setOrg] = useState<Choice>(blank);
  const [role, setRole] = useState<Choice>(blank);
  const [goalSlug, setGoalSlug] = useState(goal);
  const full = picked.length >= 4;
  const add = (p: Picked) => {
    if (!full && !picked.some((x) => x.key === p.key)) setPicked([...picked, p]);
  };
  const go = () => {
    const sp = new URLSearchParams();
    sp.set("c", picked.map((p) => p.key).join(","));
    if (goalSlug) sp.set("goal", goalSlug);
    router.push(`/compare?${sp.toString()}`);
  };

  return (
    <div className="space-y-5 border-t-2 border-ink pt-4">
      <p className="font-semibold">Your options ({picked.length} of 4)</p>
      {picked.length ? (
        <ol className="space-y-2">
          {picked.map((p, i) => (
            <li key={p.key} className="flex items-center justify-between gap-3 border border-rule bg-card px-3 py-2">
              <span>
                <span className="tabular mr-2 text-ink-2">{i + 1}</span>
                {p.label}
              </span>
              <button type="button" className="text-sm text-alert underline" onClick={() => setPicked(picked.filter((x) => x.key !== p.key))} aria-label={`Remove ${p.label}`}>
                Remove
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-ink-2">Add two to four employers, roles or industries, for example the offers you&apos;re deciding between.</p>
      )}
      <fieldset disabled={full} className="m-0 space-y-4 border-0 p-0">
        <legend className="sr-only">Add an option</legend>
        <Autocomplete
          kinds="org"
          label="Add an employer"
          value={org}
          allowFreeText={false}
          placeholder="e.g. Evercore, McKinsey, Google"
          onChange={(c) => {
            if (c.id && c.href) {
              add({ key: `org:${c.href.split("/").pop()}`, label: c.label });
              setOrg(blank);
            } else setOrg(c);
          }}
        />
        <Autocomplete
          kinds="role"
          label="Or a role, at any employer"
          value={role}
          allowFreeText={false}
          placeholder="e.g. Investment Banking Analyst"
          onChange={(c) => {
            if (c.id && c.href) {
              add({ key: `role:${c.href.split("/").pop()}`, label: c.label });
              setRole(blank);
            } else setRole(c);
          }}
        />
        <label className="block">
          <span className="label">Or a whole industry</span>
          <select
            className="field"
            value=""
            onChange={(e) => {
              if (e.target.value) add({ key: `type:${e.target.value}`, label: ORG_TYPE_LABELS[e.target.value as (typeof ORG_TYPES)[number]] });
            }}
          >
            <option value="">Choose…</option>
            {ORG_TYPES.filter((t) => t !== "school").map((t) => (
              <option key={t} value={t}>
                {ORG_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      <label className="block">
        <span className="label">Long-term goal (optional)</span>
        <select className="field" value={goalSlug} onChange={(e) => setGoalSlug(e.target.value)}>
          <option value="">No specific goal</option>
          {tracks.map((t) => (
            <option key={t.slug} value={t.slug}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="btn w-full" disabled={picked.length < 2} onClick={go}>
        Compare
      </button>
      <p className="note">The comparison&apos;s address holds only your choices, so you can share or save it.</p>
    </div>
  );
}
