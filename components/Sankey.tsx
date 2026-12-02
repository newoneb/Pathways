// Sankey of where people go after a firm or group (spec F2). Layout by d3-sankey on the server,
// rendered as a static SVG: nothing to hydrate on the phone. Print-like: flat green flows, Franklin labels.
import { sankey, sankeyLinkHorizontal } from "d3-sankey";

type Flow = { label: string; pct: number };

export function Sankey({ source, flows }: { source: string; flows: Flow[] }) {
  if (flows.length === 0) return null;
  const width = 720;
  const height = Math.max(160, flows.length * 44);
  const labelRoom = 250; // right-hand labels sit outside the flows
  type N = { name: string };
  type L = { source: number; target: number; value: number };
  const graph = sankey<N, L>()
    .nodeWidth(8)
    .nodePadding(18)
    .extent([
      [1, 6],
      [width - labelRoom, height - 6],
    ])({
    nodes: [{ name: source }, ...flows.map((f) => ({ name: f.label }))],
    links: flows.map((f, i) => ({ source: 0, target: i + 1, value: Math.max(1, f.pct) })),
  });
  const path = sankeyLinkHorizontal();
  return (
    <figure className="my-6">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={`Where people go after ${source}`} style={{ fontFamily: "var(--font-sans)" }}>
        {graph.links.map((l, i) => (
          <path key={i} d={path(l) ?? undefined} fill="none" stroke="var(--color-accent)" strokeOpacity={0.18} strokeWidth={Math.max(1, l.width ?? 1)} />
        ))}
        {graph.nodes.map((n, i) => {
          const y = ((n.y0 ?? 0) + (n.y1 ?? 0)) / 2;
          return (
            <g key={i}>
              <rect x={n.x0} y={n.y0} width={(n.x1 ?? 0) - (n.x0 ?? 0)} height={Math.max(1, (n.y1 ?? 0) - (n.y0 ?? 0))} fill={i === 0 ? "var(--color-ink)" : "var(--color-accent)"} />
              {i === 0 ? null : (
                <text x={(n.x1 ?? 0) + 10} y={y} dy="0.35em" fontSize={15} fill="var(--color-ink)">
                  <tspan fontWeight={600}>{flows[i - 1].pct}%</tspan>
                  <tspan dx={8}>{n.name.length > 30 ? `${n.name.slice(0, 29)}…` : n.name}</tspan>
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
