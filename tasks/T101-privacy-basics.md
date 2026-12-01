id: T101
title: privacy module part 1 (counts, bands, shares, org roll-up, public cell)
files: lib/privacy.ts
read: tests/lib/privacy.basics.test.ts
test: node_modules/.bin/vitest run tests/lib/privacy.basics.test.ts
---
# T101: create lib/privacy.ts (part 1)

Every number the public site shows passes through this module (spec §14). The test file is the exact contract.

## Exports
```ts
export const K_MIN = 5;            // never show a cell with fewer distinct verified profiles
export const SMALL_ORG_MIN = 15;   // orgs with fewer profiles display as their org type
export const SUPPRESSED_MESSAGE = "Not enough data yet — add your path to help unlock this.";

export type CountBand = "5-9" | "10-19" | "20-49" | "50+";
export type PublicCell =
  | { status: "suppressed"; message: string }
  | { status: "ok"; band: CountBand; pct: number };

export function distinctVerifiedCount(rows: { profileId: number; verified: boolean }[]): number
export function effectiveSampleSize(weights: number[]): number
export function bandCount(n: number): CountBand
export function sharePct(share: number): number
export function displayOrg(orgId: number, orgType: string, orgProfileCount: number):
  { kind: "org"; orgId: number } | { kind: "type"; orgType: string }
export function publicCell(n: number, share: number): PublicCell
```
Copy `SUPPRESSED_MESSAGE` exactly, including the em dash.

## Rules
- `distinctVerifiedCount`: the number of distinct `profileId`s among rows with `verified: true`.
- `effectiveSampleSize`: (Σw)² / Σw². Return 0 when the list is empty or Σw² is 0.
- `bandCount`: 5 to 9 → "5-9", 10 to 19 → "10-19", 20 to 49 → "20-49", 50 and up → "50+". Throw an Error when n < 5.
- `sharePct`: `Math.round(share * 20) * 5`, clamped to the range 0 to 100.
- `displayOrg`: if orgProfileCount >= SMALL_ORG_MIN return `{ kind: "org", orgId }`, else `{ kind: "type", orgType }`.
- `publicCell`: if n < K_MIN return `{ status: "suppressed", message: SUPPRESSED_MESSAGE }`, else `{ status: "ok", band: bandCount(n), pct: sharePct(share) }`.

## Constraints
Pure functions, no imports, named exports only.
