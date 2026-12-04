"use client";
// Create-a-club form (D-069): school first, then the club's name with a list of clubs already on Exits,
// so the same club isn't created twice under different spellings.
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Autocomplete, type Choice } from "./Autocomplete";

type Club = { id: number; name: string; slug: string; school: string | null };

export function ClubForm({ action }: { action: (form: FormData) => void | Promise<void> }) {
  const [school, setSchool] = useState<Choice>({ id: null, label: "" });
  const [name, setName] = useState("");
  const [hits, setHits] = useState<Club[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [picked, setPicked] = useState<Club | null>(null);
  const listId = useId();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    const q = name.trim();
    if (q.length < 2 || picked) {
      setHits([]);
      return;
    }
    const ctl = new AbortController();
    timer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/clubs/search?q=${encodeURIComponent(q)}${school.id ? `&school=${school.id}` : ""}`, { signal: ctl.signal });
        const data = (await res.json()) as { hits: Club[] };
        setHits(data.hits);
        setActive(0);
      } catch {
        // a newer keystroke took over
      }
    }, 150);
    return () => ctl.abort();
  }, [name, school.id, picked]);

  const pick = (c: Club) => {
    setPicked(c);
    setName(c.name);
    setOpen(false);
  };

  return (
    <form action={action} className="mt-8 space-y-5 border-t-2 border-ink pt-5">
      <Autocomplete kinds="school" label="School" value={school} onChange={setSchool} name="school" allowFreeText={false} placeholder="Start typing your school" />
      <label className="block">
        <span className="label">Club name</span>
        <div className="relative">
          <input
            name="name"
            required
            maxLength={80}
            className="field"
            placeholder="e.g. TAMID Group"
            value={name}
            role="combobox"
            aria-expanded={open && hits.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            autoComplete="off"
            onChange={(e) => {
              setName(e.target.value);
              setPicked(null);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={(e) => {
              if (!open || !hits.length) return;
              if (e.key === "ArrowDown") setActive((a) => Math.min(a + 1, hits.length - 1));
              else if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
              else if (e.key === "Enter") pick(hits[active]);
              else return;
              e.preventDefault();
            }}
          />
          {open && hits.length > 0 ? (
            <ul id={listId} role="listbox" aria-label="Clubs already on Aheadways" className="absolute z-20 mt-1 max-h-72 w-full overflow-auto border border-ink bg-card shadow-[0_8px_24px_-8px_rgba(18,20,22,0.25)]">
              {hits.map((c, i) => (
                <li
                  key={c.id}
                  role="option"
                  aria-selected={i === active}
                  className={`flex cursor-pointer items-baseline justify-between gap-3 border-b border-rule px-3 py-2.5 last:border-b-0 ${i === active ? "bg-accent-tint" : ""}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(c);
                  }}
                >
                  <span className="font-medium">{c.name}</span>
                  <span className="shrink-0 text-xs text-ink-2">{c.school ?? "No school"}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {!picked && name.trim().length >= 2 ? <span className="note mt-1 block">{hits.length ? "Is it one of these? Pick it instead of creating a second page." : "A new club: you'll get its page and invite link."}</span> : null}
      </label>
      {picked ? (
        <div className="border border-ink p-4" role="status" data-testid="club-exists">
          <p>
            <strong className="font-semibold">{picked.name}</strong>
            {picked.school ? ` (${picked.school})` : ""} already has a page.{" "}
            <Link href="/account/path#clubs" className="font-semibold text-accent-ink underline">Add it to your path</Link> to join, or{" "}
            <Link href={`/clubs/${picked.slug}`} className="underline">see the page</Link>.
          </p>
          <button
            type="button"
            className="btn-quiet mt-2 underline"
            onClick={() => {
              setPicked(null);
              setName("");
            }}
          >
            It&apos;s a different club
          </button>
        </div>
      ) : (
        <button className="btn">Create the page</button>
      )}
    </form>
  );
}
