"use client";
// Landing search: "Where do people from ___ end up?" Works without JavaScript via /search.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Autocomplete, type Choice } from "./Autocomplete";

export function SearchBox() {
  const router = useRouter();
  const [value, setValue] = useState<Choice>({ id: null, label: "" });
  return (
    <form action="/search" method="get" className="flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={(e) => {
      if (!value.label.trim()) e.preventDefault();
    }}>
      <div className="flex-1">
        <Autocomplete
          kinds="org,group,school,track,role"
          label="Search a firm, group, school or goal"
          placeholder="e.g. Evercore, McKinsey, Investment Banking"
          value={value}
          allowFreeText={false}
          onChange={(c) => {
            setValue(c);
            if (c.href) router.push(c.href);
          }}
        />
        <input type="hidden" name="q" value={value.label} />
      </div>
      <button className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-white">Search</button>
    </form>
  );
}
