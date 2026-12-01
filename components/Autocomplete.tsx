"use client";
// Fuzzy taxonomy autocomplete (firms, groups, roles, schools, tracks) backed by /api/search.
import { useEffect, useId, useRef, useState } from "react";

export type Choice = { id: number | null; label: string; sub?: string; href?: string };
type Hit = { kind: string; id: number; label: string; sub: string; href: string };

export function Autocomplete({
  kinds,
  value,
  onChange,
  placeholder,
  allowFreeText = true,
  filterSub,
  label,
  name,
  required,
}: {
  kinds: string;
  value: Choice;
  onChange: (c: Choice) => void;
  placeholder?: string;
  allowFreeText?: boolean;
  filterSub?: string; // groups: keep only hits belonging to this org
  label: string;
  name?: string;
  required?: boolean;
}) {
  const [hits, setHits] = useState<Hit[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => (timer.current ? clearTimeout(timer.current) : undefined), []);

  function query(text: string) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const q = filterSub ? `${filterSub} ${text}` : text;
      if (q.trim().length < 2) return setHits([]);
      const res = await fetch(`/api/search?kinds=${kinds}&q=${encodeURIComponent(q)}`);
      const data = (await res.json()) as { hits: Hit[] };
      setHits(filterSub ? data.hits.filter((h) => h.sub === filterSub) : data.hits);
      setActive(0);
    }, 150);
  }

  const pick = (h: Hit) => {
    onChange({ id: h.id, label: h.label, sub: h.sub, href: h.href });
    setOpen(false);
  };

  return (
    <label className="block text-sm">
      <span className="font-medium">{label}</span>
      <div className="relative mt-1">
        <input
          className="w-full rounded-md border border-rule bg-card px-3 py-2"
          value={value.label}
          placeholder={placeholder}
          required={required}
          role="combobox"
          aria-expanded={open && hits.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          onChange={(e) => {
            onChange({ id: null, label: e.target.value });
            setOpen(true);
            query(e.target.value);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (!open || hits.length === 0) return;
            if (e.key === "ArrowDown") setActive((a) => Math.min(a + 1, hits.length - 1));
            else if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
            else if (e.key === "Enter") {
              e.preventDefault();
              pick(hits[active]);
            } else return;
            e.preventDefault();
          }}
        />
        {name ? <input type="hidden" name={name} value={value.id ?? ""} /> : null}
        {open && hits.length > 0 ? (
          <ul id={listId} role="listbox" className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-md border border-rule bg-card shadow-lg">
            {hits.map((h, i) => (
              <li
                key={`${h.kind}-${h.id}`}
                role="option"
                aria-selected={i === active}
                className={`cursor-pointer px-3 py-2 ${i === active ? "bg-accent-soft" : ""}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(h);
                }}
              >
                <span className="font-medium">{h.label}</span> <span className="text-xs text-muted">{h.sub}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {allowFreeText && value.label && value.id === null ? <span className="mt-1 block text-xs text-muted">Not in our list yet. We&apos;ll match it for you.</span> : null}
    </label>
  );
}
