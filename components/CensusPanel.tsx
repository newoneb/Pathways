// Census-derived numbers, always labeled with their source (spec §20).
import { Bar } from "./Distribution";

export function CensusPanel({ title, note, items, source }: { title: string; note?: string; items: { label: string; pct: number }[]; source: string }) {
  if (items.length === 0) return null;
  return (
    <section className="mt-8 rounded-lg border border-rule bg-card p-4">
      <h3 className="text-base font-semibold">{title}</h3>
      {note ? <p className="mt-1 text-xs text-muted">{note}</p> : null}
      <ul className="mt-2 divide-y divide-rule/70">
        {items.map((i) => (
          <Bar key={i.label} label={i.label} pct={i.pct} tone="warm" />
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted">Source: {source}</p>
    </section>
  );
}
