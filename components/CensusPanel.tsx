// Census-derived numbers, always labeled with their source (spec §20) and set apart in slate.
import { LeagueTable } from "./Distribution";

export function CensusPanel({ title, note, items, source }: { title: string; note?: string; items: { label: string; pct: number }[]; source: string }) {
  if (items.length === 0) return null;
  return (
    <section className="mt-12 border border-[#c9d3e0] bg-census-tint p-4 sm:p-6" aria-label={title}>
      <h3 className="text-lg">{title}</h3>
      <p className="note mt-1">
        <span className="font-semibold text-census">U.S. Census Bureau data.</span> {note}
      </p>
      <div className="mt-4">
        <LeagueTable rows={items.map((i) => ({ key: i.label, label: i.label, pct: i.pct }))} tone="census" showPeople={false} caption={title} />
      </div>
      <p className="note mt-3">Source: {source}</p>
    </section>
  );
}
