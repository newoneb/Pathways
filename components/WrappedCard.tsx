// The Wrapped card as HTML (preview and public page). The downloadable image mirrors this layout.
import type { CardData } from "@/lib/wrapped-card";

export const THEMES = {
  ink: { bg: "#121416", fg: "#fbfbf8", accent: "#7fd1ae", rule: "#2c3036", sub: "#b8bcc2" },
  green: { bg: "#0d6b4e", fg: "#fbfbf8", accent: "#e8f2ed", rule: "#2a8566", sub: "#cfe5da" },
  paper: { bg: "#fbfbf8", fg: "#121416", accent: "#0d6b4e", rule: "#d9d9d3", sub: "#4a4f57" },
} as const;

export function WrappedCard({ data }: { data: CardData }) {
  const c = THEMES[data.theme];
  return (
    <div className="aspect-[4/5] w-full max-w-md p-7 sm:p-9" style={{ background: c.bg, color: c.fg }}>
      <div className="flex h-full flex-col">
        <p className="font-serif text-2xl font-semibold">Exits</p>
        <p className="mt-3 font-serif text-3xl leading-tight font-semibold sm:text-4xl">{data.headline}</p>
        <dl className="mt-6 flex-1">
          {data.items.map((i) => (
            <div key={i.label} className="flex items-baseline justify-between gap-4 py-2" style={{ borderBottom: `1px solid ${c.rule}` }}>
              <dt className="text-sm" style={{ color: c.sub }}>{i.label}</dt>
              <dd className="tabular text-right font-serif text-2xl font-semibold" style={{ color: c.accent }}>{i.value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs" style={{ color: c.sub }}>Make yours at Exits: where people like you actually ended up.</p>
      </div>
    </div>
  );
}
