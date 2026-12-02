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
  large = false,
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
  large?: boolean;
}) {
  const [hits, setHits] = useState<Hit[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const listId = useId();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef<AbortController | null>(null);
  const latest = useRef("");
  const cache = useRef(new Map<string, Hit[]>());

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      inflight.current?.abort();
    },
    [],
  );

  const show = (all: Hit[]) => {
    setHits(filterSub ? all.filter((h) => h.sub === filterSub) : all);
    setActive(0);
  };

  // Only the answer to what's in the box right now may be shown: older requests are cancelled,
  // and a late answer to an older query is ignored. Answers are remembered for backspacing.
  function query(text: string) {
    if (timer.current) clearTimeout(timer.current);
    const q = (filterSub ? `${filterSub} ${text}` : text).trim();
    latest.current = q;
    if (q.length < 2) {
      inflight.current?.abort();
      setLoading(false);
      return setHits([]);
    }
    const cached = cache.current.get(q);
    if (cached) {
      inflight.current?.abort();
      setLoading(false);
      return show(cached);
    }
    setLoading(true);
    timer.current = setTimeout(async () => {
      inflight.current?.abort();
      const controller = new AbortController();
      inflight.current = controller;
      try {
        const res = await fetch(`/api/search?kinds=${kinds}&q=${encodeURIComponent(q)}`, { signal: controller.signal });
        const data = (await res.json()) as { hits: Hit[] };
        cache.current.set(q, data.hits);
        if (latest.current === q) show(data.hits);
      } catch {
        // aborted or offline: the newer request (or the next keystroke) takes over
      } finally {
        if (latest.current === q) setLoading(false);
      }
    }, 120);
  }

  const pick = (h: Hit) => {
    onChange({ id: h.id, label: h.label, sub: h.sub, href: h.href });
    setOpen(false);
  };

  return (
    <label className="block">
      <span className="label">{label}</span>
      <div className="relative">
        <input
          className={`field${large ? " sm:min-h-14 sm:text-lg" : ""}`}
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
          <ul id={listId} role="listbox" className="absolute z-20 mt-1 max-h-72 w-full overflow-auto border border-ink bg-card shadow-[0_8px_24px_-8px_rgba(18,20,22,0.25)]">
            {hits.map((h, i) => (
              <li
                key={`${h.kind}-${h.id}`}
                role="option"
                aria-selected={i === active}
                className={`flex cursor-pointer items-baseline justify-between gap-3 border-b border-rule px-3 py-2.5 last:border-b-0 ${i === active ? "bg-accent-tint" : ""}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(h);
                }}
              >
                <span className="font-medium">{h.label}</span>
                <span className="shrink-0 text-xs text-ink-2">{h.sub}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {loading && open ? (
        <span className="note mt-1 block" aria-live="polite">
          Searching…
        </span>
      ) : null}
      {allowFreeText && value.label && value.id === null ? <span className="note mt-1 block">Not in the list yet. We&apos;ll match it for you.</span> : null}
    </label>
  );
}
