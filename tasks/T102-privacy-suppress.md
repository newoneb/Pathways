id: T102
title: privacy module part 2 (complementary suppression)
files: lib/privacy.ts
read: tests/lib/privacy.suppress.test.ts tests/lib/privacy.basics.test.ts
test: node_modules/.bin/vitest run tests/lib/privacy.suppress.test.ts tests/lib/privacy.basics.test.ts
---
# T102: add complementarySuppress to lib/privacy.ts

Keep everything already in `lib/privacy.ts` unchanged and add one export:

```ts
export function complementarySuppress(cells: Record<string, number>, groups: string[][]): string[]
```

`cells` maps a cell key to n, the number of distinct verified profiles in that cell. Each group lists cell keys whose sum is published. If exactly one cell in a group is hidden, a reader could subtract the others from the total and recover it (spec §14 rules 1 and 2).

## Algorithm
1. Hide every cell with n < K_MIN.
2. Repeat full passes over `groups`, in the given order, until a pass hides nothing new. For each group: if exactly one of its cells is hidden and at least one is visible, hide the visible cell with the smallest n. On a tie, hide the alphabetically smallest key.
3. Return all hidden keys, sorted alphabetically.

Cells that belong to no group still get step 1. Every key in a group exists in `cells`.

## Constraints
No imports. Do not change the existing exports.
