"use client";
// A firm field for plain forms: type any name (D-055 adds firms that aren't listed) or pick a match.
// Posts the typed name as `name` and the matched id, if any, as `idName`.
import { useState } from "react";
import { Autocomplete, type Choice } from "./Autocomplete";

export function OrgField({ name, idName, label, placeholder }: { name: string; idName: string; label: string; placeholder?: string }) {
  const [org, setOrg] = useState<Choice>({ id: null, label: "" });
  return (
    <>
      <Autocomplete kinds="org" label={label} value={org} onChange={setOrg} name={idName} placeholder={placeholder ?? "Any firm, e.g. Evercore"} />
      <input type="hidden" name={name} value={org.label} />
    </>
  );
}
