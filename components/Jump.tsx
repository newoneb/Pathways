"use client";
// Autocomplete that goes straight to the picked item's page.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Autocomplete, type Choice } from "./Autocomplete";

export function Jump({ kinds, label, placeholder }: { kinds: string; label: string; placeholder?: string }) {
  const router = useRouter();
  const [value, setValue] = useState<Choice>({ id: null, label: "" });
  return (
    <Autocomplete
      kinds={kinds}
      label={label}
      value={value}
      allowFreeText={false}
      placeholder={placeholder}
      large
      onChange={(c) => {
        setValue(c);
        if (c.id && c.href) router.push(c.href);
      }}
    />
  );
}
