// Reverse paths (spec F4, §17.4, ARCHITECTURE.md C4). Pure functions over aggregate rows.
import { joinPath, parseNode, splitPath } from "./nodes";

export type Edge = { from: string; to: string; n: number }; // n = distinct verified profiles
export type PathRow = { path: string; n: number; nVerified: number; medianYears: number | null };
export type RankedPath = { nodes: string[]; nVerified: number; probability: number; medianYears: number | null };

export const MAX_HOPS = 4;
export const MIN_PATH_N = 5;

/** P(next | current) for every edge, from verified transition counts. */
export function transitionProbabilities(edges: Edge[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of edges) out.set(e.from, (out.get(e.from) ?? 0) + e.n);
  const p = new Map<string, number>();
  for (const e of edges) {
    const total = out.get(e.from) ?? 0;
    if (total > 0) p.set(`${e.from}\u0000${e.to}`, e.n / total);
  }
  return p;
}

/** §17.4: P(path) = Π P(next | current). Missing edges give 0. */
export function pathProbability(nodes: string[], probs: Map<string, number>): number {
  let p = 1;
  for (let i = 0; i < nodes.length - 1; i++) p *= probs.get(`${nodes[i]}\u0000${nodes[i + 1]}`) ?? 0;
  return p;
}

/**
 * The spec's backward search (§17.4, F4 algorithm): every path of up to `maxHops` edges that ends
 * at `target`, scored by Π P(next|current), ranked by score then by total n (sum of edge counts).
 * Paths whose weakest edge has n < MIN_PATH_N are dropped. Kept as the Markov score used for
 * tie-breaking and the "unusual but real" order; C4 ranks by observed full-path counts first.
 */
export function backwardSearch(edges: Edge[], target: string, maxHops = MAX_HOPS): { nodes: string[]; probability: number; totalN: number }[] {
  const probs = transitionProbabilities(edges);
  const incoming = new Map<string, Edge[]>();
  for (const e of edges) {
    if (!incoming.has(e.to)) incoming.set(e.to, []);
    incoming.get(e.to)!.push(e);
  }
  const results: { nodes: string[]; probability: number; totalN: number }[] = [];
  const walk = (nodes: string[], minEdge: number, totalN: number) => {
    if (nodes.length > 1 && minEdge >= MIN_PATH_N) {
      results.push({ nodes, probability: pathProbability(nodes, probs), totalN });
    }
    if (nodes.length - 1 >= maxHops) return;
    for (const e of incoming.get(nodes[0]) ?? []) {
      if (nodes.includes(e.from)) continue; // no cycles
      walk([e.from, ...nodes], Math.min(minEdge, e.n), totalN + e.n);
    }
  };
  walk([target], Number.POSITIVE_INFINITY, 0);
  return results.sort((a, b) => b.probability - a.probability || b.totalN - a.totalN || joinPath(a.nodes).localeCompare(joinPath(b.nodes)));
}

/**
 * C4: routes into a target role family, ranked by how many verified people actually took the
 * whole route. Ties break by P(path), then by key. "Unusual but real" = observed at least
 * MIN_PATH_N times but not in the top list, ordered by lowest P(path) first.
 */
export function rankReversePaths(rows: PathRow[], edges: Edge[], targetFamily: string, topN = 5, unusualN = 5): { top: RankedPath[]; unusual: RankedPath[] } {
  const probs = transitionProbabilities(edges);
  const candidates: RankedPath[] = rows
    .map((r) => ({ nodes: splitPath(r.path), nVerified: r.nVerified, medianYears: r.medianYears, probability: 0 }))
    .filter((r) => r.nodes.length >= 2 && r.nodes.length - 1 <= MAX_HOPS)
    .filter((r) => parseNode(r.nodes[r.nodes.length - 1]).family === targetFamily)
    .filter((r) => r.nVerified >= MIN_PATH_N)
    .map((r) => ({ ...r, probability: pathProbability(r.nodes, probs) }));

  const byKey = (a: RankedPath, b: RankedPath) => joinPath(a.nodes).localeCompare(joinPath(b.nodes));
  const ranked = [...candidates].sort((a, b) => b.nVerified - a.nVerified || b.probability - a.probability || byKey(a, b));
  const top = ranked.slice(0, topN);
  const topKeys = new Set(top.map((r) => joinPath(r.nodes)));
  const unusual = candidates
    .filter((r) => !topKeys.has(joinPath(r.nodes)))
    .sort((a, b) => a.probability - b.probability || a.nVerified - b.nVerified || byKey(a, b))
    .slice(0, unusualN);
  return { top, unusual };
}
