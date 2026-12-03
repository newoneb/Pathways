"use client";
// School picker for the edit-your-path form; starts on the current school.
import { useState } from "react";
import { Autocomplete, type Choice } from "./Autocomplete";

export function SchoolField({ initial }: { initial: Choice }) {
  const [school, setSchool] = useState<Choice>(initial);
  return <Autocomplete kinds="school" label="School" value={school} onChange={setSchool} name="school" allowFreeText={false} placeholder="Start typing your school" />;
}
