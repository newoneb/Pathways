"use client";
// Add a club to your path (D-070): pick it from the clubs already on Exits (your school's first), or add
// a new one by name. Typing a name that's already there joins that club instead of making a second page.
import { useEffect, useId, useRef, useState } from "react";

type Club = { id: number; name: string; slug: string; school: string | null };

export function ClubPicker({ action, schoolId, schoolName }: { action: (form: FormData) => void | Promise<void>; schoolId: number | null; schoolName: string | null }) {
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
        const res = await fetch(`/api/clubs/search?q=${encodeURIComponent(q)}${schoolId ? `&school=${schoolId}` : ""}`, { signal: ctl.signal });
        setHits(((await res.json()) as { hits: Club[] }).hits);
        setActive(0);
      } catch {
        // a newer keystroke took over
      }
    }, 150);
    return () => ctl.abort();
  }, [name, schoolId, picked]);

  const typed = name.trim();
  // The last option adds what was typed as a new club, unless it's exactly a club in the list.
  const exact = hits.some((h) => h.name.toLowerCase() === typed.toLowerCase());
  const options: (Club | null)[] = typed.length >= 2 && !picked ? [...hits, ...(exact ? [] : [null])] : [];
  const pick = (c: Club | null) => {
    if (c) {
      setPicked(c);
      setName(c.name);
    }
    setOpen(false);
  };

  return (
    <form action={action} className="flex flex-wrap items-end gap-3" data-testid="club-picker">
      <input type="hidden" name="clubId" value={picked?.id ?? ""} />
      <label className="block min-w-0 flex-1 basis-72">
        <span className="label">Add a club</span>
        <div className="relative">
          <input
            name="name"
            maxLength={80}
            className="field"
            placeholder="e.g. TAMID Group"
            value={name}
            role="combobox"
            aria-expanded={open && options.length > 0}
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
              if (!open || !options.length) return;
              if (e.key === "ArrowDown") setActive((a) => Math.min(a + 1, options.length - 1));
              else if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
              else if (e.key === "Enter") pick(options[active]);
              else return;
              e.preventDefault();
            }}
          />
          {open && options.length > 0 ? (
            <ul id={listId} role="listbox" aria-label="Clubs" className="absolute z-20 mt-1 max-h-72 w-full overflow-auto border border-ink bg-card shadow-[0_8px_24px_-8px_rgba(18,20,22,0.25)]">
              {options.map((c, i) => (
                <li
                  key={c?.id ?? "new"}
                  role="option"
                  aria-selected={i === active}
                  className={`flex cursor-pointer items-baseline justify-between gap-3 border-b border-rule px-3 py-2.5 last:border-b-0 ${i === active ? "bg-accent-tint" : ""}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(c);
                  }}
                >
                  {c ? (
                    <>
                      <span className="font-medium">{c.name}</span>
                      <span className="shrink-0 text-xs text-ink-2">{c.school ?? "No school"}</span>
                    </>
                  ) : (
                    <span>
                      Add <strong className="font-semibold">&ldquo;{typed}&rdquo;</strong> as a new club{schoolName ? ` at ${schoolName}` : ""}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </label>
      <button className="btn !min-h-11" disabled={typed.length < 2}>
        Add
      </button>
    </form>
  );
}
