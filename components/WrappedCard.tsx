// The Wrapped card as HTML (preview and public page). The downloadable image mirrors this layout.
// Theme keys stay as stored on existing cards (ink, green, paper); their colors are the brand's (D-071).
import type { CardData } from "@/lib/wrapped-card";

export const THEMES = {
  ink: { bg: "#173D32", fg: "#F4F1E9", accent: "#C5DF83", rule: "#3F5D53", sub: "#C3C9C1", logo: "/brand/aheadways-wordmark-ivory.svg" },
  green: { bg: "#C5DF83", fg: "#173D32", accent: "#173D32", rule: "#A6C065", sub: "#2F4A3E", logo: "/brand/aheadways-wordmark.svg" },
  paper: { bg: "#F4F1E9", fg: "#173D32", accent: "#173D32", rule: "#D8D3C3", sub: "#52665C", logo: "/brand/aheadways-wordmark.svg" },
} as const;

export function WrappedCard({ data }: { data: CardData }) {
  const c = THEMES[data.theme];
  return (
    <div className="aspect-[4/5] w-full max-w-md p-7 sm:p-9" style={{ background: c.bg, color: c.fg }}>
      <div className="flex h-full flex-col">
        <img src={c.logo} alt="Aheadways" width={126} height={22} className="h-[1.375rem] w-auto self-start" />
        <p className="mt-4 font-display text-3xl leading-tight font-bold tracking-[-0.02em] sm:text-4xl">{data.headline}</p>
        <dl className="mt-6 flex-1">
          {data.items.map((i) => (
            <div key={i.label} className="flex items-baseline justify-between gap-4 py-2" style={{ borderBottom: `1px solid ${c.rule}` }}>
              <dt className="text-sm" style={{ color: c.sub }}>{i.label}</dt>
              <dd className="tabular text-right font-display text-2xl font-bold" style={{ color: c.accent }}>{i.value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs" style={{ color: c.sub }}>Make yours at Aheadways: where people like you actually ended up.</p>
      </div>
    </div>
  );
}
