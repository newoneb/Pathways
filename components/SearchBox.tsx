"use client";
// Home search: firms, groups, schools, roles and tracks. Works without JavaScript via /search.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Autocomplete, type Choice } from "./Autocomplete";

export function SearchBox() {
  const router = useRouter();
  const [value, setValue] = useState<Choice>({ id: null, label: "" });
  return (
    <form
      action="/search"
      method="get"
      role="search"
      className="flex flex-col gap-2 sm:flex-row sm:items-end"
      onSubmit={(e) => {
        if (!value.label.trim()) e.preventDefault();
      }}
    >
      <div className="flex-1">
        <Autocomplete
          kinds="org,group,school,track,role"
          label="Search a firm, school, role or track"
          placeholder="Evercore, Stanford, Private Equity Associate"
          value={value}
          allowFreeText={false}
          large
          onChange={(c) => {
            setValue(c);
            if (c.href) router.push(c.href);
          }}
        />
        <input type="hidden" name="q" value={value.label} />
      </div>
      <button className="btn sm:min-h-14 sm:px-6">Search</button>
    </form>
  );
}
