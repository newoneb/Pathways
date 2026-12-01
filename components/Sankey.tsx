// Sankey of where people go after a firm or group (spec F2). Layout by d3-sankey on the server,
// rendered as a static SVG: nothing to hydrate on the phone.
import { sankey, sankeyLinkHorizontal } from "d3-sankey";

type Flow = { label: string; pct: number };

export function Sankey({ source, flows }: { source: string; flows: Flow[] }) {
  if (flows.length === 0) return null;
  const width = 640;
  const height = Math.max(120, flows.length * 40);
  type N = { name: string };
  type L = { source: number; target: number; value: number };
  const graph = sankey<N, L>()
    .nodeWidth(10)
    .nodePadding(14)
    .extent([
      [1, 8],
      [width - 1, height - 8],
    ])({
    nodes: [{ name: source }, ...flows.map((f) => ({ name: f.label }))],
    links: flows.map((f, i) => ({ source: 0, target: i + 1, value: Math.max(1, f.pct) })),
  });
  const path = sankeyLinkHorizontal();
  return (
    <figure className="my-4">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={`Where people go after ${source}`}>
        {graph.links.map((l, i) => (
          <path key={i} d={path(l) ?? undefined} fill="none" stroke="var(--color-accent)" strokeOpacity={0.22} strokeWidth={Math.max(1, l.width ?? 1)} />
        ))}
        {graph.nodes.map((n, i) => (
          <g key={i}>
            <rect x={n.x0} y={n.y0} width={(n.x1 ?? 0) - (n.x0 ?? 0)} height={Math.max(1, (n.y1 ?? 0) - (n.y0 ?? 0))} fill={i === 0 ? "var(--color-ink)" : "var(--color-accent)"} />
            <text
              x={i === 0 ? (n.x1 ?? 0) + 6 : (n.x0 ?? 0) - 6}
              y={((n.y0 ?? 0) + (n.y1 ?? 0)) / 2}
              dy="0.35em"
              textAnchor={i === 0 ? "start" : "end"}
              fontSize={13}
              fill="var(--color-ink)"
            >
              {i === 0 ? n.name : `${n.name} · ${flows[i - 1].pct}%`}
            </text>
          </g>
        ))}
      </svg>
    </figure>
  );
}
