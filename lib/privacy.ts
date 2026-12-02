// Privacy module: every number the public site shows passes through here (spec §14, ARCHITECTURE.md §5).
// Written by the local worker (T101, T102); reviewed and hardened by the CTO.
// n always means distinct VERIFIED profiles (C3). Public counts are banded and shares rounded (C2).

export const K_MIN = 5;
export const SMALL_ORG_MIN = 15;
export const SUPPRESSED_MESSAGE = "Not enough data yet — add your path to help unlock this.";

export type CountBand = "5-9" | "10-19" | "20-49" | "50+";
export type PublicCell =
  | { status: "suppressed"; message: string }
  | { status: "ok"; band: CountBand; pct: number };

export function distinctVerifiedCount(rows: { profileId: number; verified: boolean }[]): number {
  const verifiedIds = new Set<number>();
  for (const row of rows) {
    if (row.verified) {
      verifiedIds.add(row.profileId);
    }
  }
  return verifiedIds.size;
}

export function effectiveSampleSize(weights: number[]): number {
  if (weights.length === 0) {
    return 0;
  }
  const sumW = weights.reduce((acc, w) => acc + w, 0);
  const sumW2 = weights.reduce((acc, w) => acc + w * w, 0);
  if (sumW2 === 0) {
    return 0;
  }
  return (sumW * sumW) / sumW2;
}

export function bandCount(n: number): CountBand {
  if (!Number.isFinite(n) || n < K_MIN) {
    throw new Error("Count below K_MIN");
  }
  if (n >= 50) {
    return "50+";
  }
  if (n >= 20) {
    return "20-49";
  }
  if (n >= 10) {
    return "10-19";
  }
  return "5-9";
}

export function sharePct(share: number): number {
  const raw = Math.round(share * 20) * 5;
  if (raw < 0) return 0;
  if (raw > 100) return 100;
  return raw;
}

export function displayOrg(orgId: number, orgType: string, orgProfileCount: number):
  { kind: "org"; orgId: number } | { kind: "type"; orgType: string } {
  if (orgProfileCount >= SMALL_ORG_MIN) {
    return { kind: "org", orgId };
  }
  return { kind: "type", orgType };
}

export function publicCell(n: number, share: number): PublicCell {
  if (!Number.isFinite(n) || n < K_MIN) {
    return { status: "suppressed", message: SUPPRESSED_MESSAGE };
  }
  return { status: "ok", band: bandCount(n), pct: sharePct(share) };
}

export function complementarySuppress(cells: Record<string, number>, groups: string[][]): string[] {
  const hidden = new Set<string>();

  // Step 1: Hide every cell with n < K_MIN
  for (const key of Object.keys(cells)) {
    if (cells[key] < K_MIN) {
      hidden.add(key);
    }
  }

  // Step 2: Repeat passes until no new cells are hidden
  let changed = true;
  while (changed) {
    changed = false;
    for (const group of groups) {
      const hiddenInGroup = group.filter((k) => hidden.has(k));
      const visibleInGroup = group.filter((k) => !hidden.has(k));

      // If exactly one cell is hidden and at least one is visible, hide the smallest visible one
      if (hiddenInGroup.length === 1 && visibleInGroup.length >= 1) {
        // Find the visible cell with the smallest n, breaking ties by key alphabetically
        let targetKey = visibleInGroup[0];
        for (const key of visibleInGroup.slice(1)) {
          if (cells[key] < cells[targetKey] || (cells[key] === cells[targetKey] && key < targetKey)) {
            targetKey = key;
          }
        }
        hidden.add(targetKey);
        changed = true;
      }
    }
  }

  // Step 3: Return all hidden keys, sorted alphabetically
  return Array.from(hidden).sort();
}

// ---------------------------------------------------------------------------------------------
// Distributions: every breakdown a public page shows (where people went, outcome mixes).
// Added by the CTO for Phases 4-7. Composes the rules above; nothing here bypasses them.
// ---------------------------------------------------------------------------------------------

/** One category of a breakdown. n = distinct profiles; nVerified = distinct verified profiles (C3). */
export type DistInput = { key: string; n: number; nVerified: number };
export type SafeItem = { key: string; band: CountBand; pct: number };
export type SafeDistribution =
  | { status: "suppressed"; message: string }
  | { status: "ok"; total: CountBand; items: SafeItem[]; other: { band: CountBand; pct: number } | null; multi?: boolean };

export const UNVERIFIED_WEIGHT = 0.25; // spec F1

/** Display weight of a cell: verified profiles count 1, the rest 0.25 (spec F1). */
export function cellWeight(n: number, nVerified: number): number {
  return nVerified + UNVERIFIED_WEIGHT * Math.max(0, n - nVerified);
}

/**
 * Turns raw category counts into what a page may show:
 *  - nothing at all when the whole breakdown has fewer than K_MIN verified profiles (rule 1);
 *  - small categories hidden, plus complementary cells so none can be backed out of the total (rule 2);
 *  - hidden categories merged into "Other" only when that merged cell itself reaches K_MIN;
 *  - counts as bands and shares rounded to 5% (C2). Shares use verification weights.
 */
export function safeDistribution(rows: DistInput[]): SafeDistribution {
  const clean = rows.filter((r) => Number.isFinite(r.nVerified) && Number.isFinite(r.n) && r.n > 0);
  const totalVerified = clean.reduce((s, r) => s + r.nVerified, 0);
  if (totalVerified < K_MIN) return { status: "suppressed", message: SUPPRESSED_MESSAGE };

  const totalWeight = clean.reduce((s, r) => s + cellWeight(r.n, r.nVerified), 0);
  const cells: Record<string, number> = {};
  for (const r of clean) cells[r.key] = r.nVerified;
  const hidden = new Set(complementarySuppress(cells, [clean.map((r) => r.key)]));

  const items: SafeItem[] = clean
    .filter((r) => !hidden.has(r.key))
    .sort((a, b) => cellWeight(b.n, b.nVerified) - cellWeight(a.n, a.nVerified) || (a.key < b.key ? -1 : 1))
    .map((r) => ({ key: r.key, band: bandCount(r.nVerified), pct: sharePct(cellWeight(r.n, r.nVerified) / totalWeight) }));

  const hiddenRows = clean.filter((r) => hidden.has(r.key));
  const otherVerified = hiddenRows.reduce((s, r) => s + r.nVerified, 0);
  const otherWeight = hiddenRows.reduce((s, r) => s + cellWeight(r.n, r.nVerified), 0);
  const other = otherVerified >= K_MIN ? { band: bandCount(otherVerified), pct: sharePct(otherWeight / totalWeight) } : null;

  return { status: "ok", total: bandCount(totalVerified), items, other };
}

/** A single public count (people at a firm, paths mapped at a school). */
export function publicCount(nVerified: number): { status: "suppressed"; message: string } | { status: "ok"; band: CountBand } {
  if (!Number.isFinite(nVerified) || nVerified < K_MIN) return { status: "suppressed", message: SUPPRESSED_MESSAGE };
  return { status: "ok", band: bandCount(nVerified) };
}
