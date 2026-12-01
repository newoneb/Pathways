# Exits: Architecture (v1)

Draft for approval, 2026-11-30. `EXITS_SPEC.md` stays the source of truth. This file records how we build it and the few places I propose to deviate (section 7). Decisions land in `DECISIONS.md` once approved.

## 1. Stack (spec §11): confirmed

| Layer | Choice | Note |
|---|---|---|
| App | Next.js App Router, TypeScript (strict), React Server Components | Public pages render on the server (SEO for F3/F4) |
| Database | Postgres via Drizzle | Production: Supabase (Postgres + Auth). Local dev and tests: **PGlite** (change C1) |
| Styling | Tailwind CSS | Editorial, chart-first, mobile-first |
| Charts | `d3-sankey` for layout, rendered as React SVG; Recharts for bars and histograms | |
| Share images | Next.js `ImageResponse` | |
| Search | Postgres full-text + `pg_trgm` | PGlite ships `pg_trgm`, so fuzzy search is testable locally |
| LLM | OpenAI-compatible client, `LLM_BASE_URL` / `LLM_MODEL` | Dev uses the same Ollama as the workers. Normalization only |
| Tests | Vitest (unit + integration on PGlite), Playwright (e2e) | |
| Deploy | Vercel + Supabase | Needs your accounts; I'll ask at Phase 8 |

Versions: current stable at Phase 1 install, pinned by the lockfile. Every new dependency gets a `DECISIONS.md` entry.

## 2. How the pieces fit

```
browser ──▶ Next.js page (server) ──▶ lib/privacy.ts ──▶ derived tables (*_agg)
                                                               ▲
/submit ──▶ /api/submit ──▶ raw tables ──▶ scripts/recompute.ts ┘   (job; the only writer of *_agg)
/match  ──▶ lib/match.ts (reads raw profiles) ──▶ lib/privacy.ts (n_eff ≥ 5) ──▶ page
```

Enforced rules, so privacy doesn't depend on discipline:
1. **Public code never touches raw tables.** `privacy.ts` returns a branded `Safe<T>` type, and UI components accept only `Safe<T>`. A `no-restricted-imports` lint rule allows table imports only in `lib/privacy.ts`, `lib/match.ts`, `scripts/` and `app/admin/`.
2. **Derived tables are written only by the recompute job.** Users never write them (spec §13).
3. **Deletion** cascades from `users` through every raw table, then queues a recompute (spec §14.6).

## 3. Schema (spec §13): confirmed, with additions

All spec tables are kept as written. Additions and changes (each logged in `DECISIONS.md` when built):

- `profiles.is_synthetic` (bool): marks the 300 Phase 3 fixtures. Recompute excludes them in production.
- `profiles.visibility` dropped. A column that can only hold "anonymous" is just a future bug.
- `users`: `attested_13_plus_at`, `attested_adult_or_enrolled_at` (timestamps). Spec §14.7 needs age gates but defines no storage, and we store attestations, not birthdates.
- `normalization_queue` (id, kind: org|group|role, raw_text, suggestion_id, confidence, status, created_at): the §15 low-confidence review queue, kept separate from `moderation_flags`.
- `rate_limits` (key, window_start, count): Postgres-backed rate limiting, so no Redis.
- `attempts` unique on (profile_id, track_id, cycle_year).
- **Verification weight** w = 1 if the user verified with an edu or work email, else 0.25. `positions.verified_level` stays for later (document verification) but is unused in v1 weights.
- `transitions_agg` node keys are text `family|org_type|org_id|group_id` (`-` for null), decoded by a view.
- `track_outcomes_agg` uses grouping sets: NULL in a dimension means "all". Single-filter views read precomputed marginals and never subtract.
- New `path_counts_agg` (path, hops, n, n_verified, median_years): see C4.
- Every foreign key to `users` is `ON DELETE CASCADE`.

## 4. Folder layout (spec §12): confirmed

```
/app  /components
/db         schema.ts, migrations/, seed/ (taxonomy JSON, ingest scripts)
/lib        privacy.ts match.ts paths.ts scoring.ts llm.ts verify.ts slug.ts
/scripts    recompute.ts sitemap.ts ingest-*.ts
            + worker pipeline: setup.sh runner.sh dispatch.sh model.sh cto.sh worker.env
/tasks      task cards (the worker's instructions)
/tests      unit/ integration/ e2e/
/.tools     project-local Node (git-ignored)    /.jobs  runner queue and logs (git-ignored)
DECISIONS.md  BUILD_LOG.md  ARCHITECTURE.md  README.md
```

## 5. Privacy module (spec §14)

```ts
type Cell = { key: string; n: number; weight: number }   // n = distinct VERIFIED profiles
suppress(groups: Cell[][]): Safe<Cell>[][]                // rules 1 + 2
rollupSmallOrgs(cells, orgTotals): Cell[]                 // rule 5
safeMatch(weights: number[]): Safe<...> | Suppressed      // n_eff = (Σw)² / Σw² ≥ 5
```

How I read the rules (interpretations, not changes):
- **"n" counts distinct verified profiles, not rows.** One person with three Evercore stints counts once. Otherwise a single user could unlock a cell alone. Unverified profiles add weight 0.25 to displayed shares and 0 to n (spec F1).
- **Complementary suppression repeats until nothing changes.** In every group a reader can sum (a breakdown and its total), one hidden cell can be backed out, so the next-smallest visible cell is hidden too. One pass isn't enough: the second hidden cell can leave another group with exactly one hidden cell, so we loop until stable.
- **Rule 5** counts distinct profiles across the whole org (fewer than 15 means it displays as its org type).

## 6. Algorithms (spec §17): implemented exactly, plus these notes

- **17.1 Similarity:** GPA band index runs 0–4. Jaccard(∅, ∅) = 0. Top-K ties break by profile id, so identical input gives identical output (F5 acceptance).
- **17.2 Shrinkage:** each outcome's Beta(α·π_o + s, α(1 − π_o) + (N − s)) is the marginal of Dirichlet(α·π + counts). So the point estimates (posterior means) and the 80% intervals come from one coherent model and stay mutually consistent. Beta quantiles are computed in-house (regularized incomplete beta, then bisection) and tested against known values, with no stats dependency.
- **17.3 Optionality:** plug-in entropy is biased low for small samples, by about (K − 1)/(2n) nats (Miller–Madow), and the n ≥ 20 floor keeps that bias small. Entropy also depends on how finely nodes are split (org vs group), so min–max normalization runs separately per granularity level.
- **17.4 Reverse paths:** see C4.

## 7. Changes I'd make to the spec

| # | Change | Why | Needs your OK? |
|---|---|---|---|
| C1 | **PGlite instead of Docker Postgres locally** | Docker isn't installed, and Docker Desktop's VM would compete for RAM with the 22 GB worker model on a 32 GB Mac. PGlite is real Postgres compiled to WASM, running in-process, with `pg_trgm` and a Drizzle driver, so each test gets a fresh database in milliseconds. Production stays Supabase. Risk: small gaps against server Postgres, so migrations also run against Supabase before deploy. | Yes |
| C2 | **Banded counts on public pages** (n shown as 5–9, 10–19, 20–49, 50+; shares rounded to 5%) | k ≥ 5 per cell doesn't stop *differencing*. Compare two published numbers that differ by one person (an unfiltered vs a GPA-filtered Plan B page, or a page before vs after one submission) and that person's outcome falls out. Banding and rounding make single-person differences invisible. Exact n stays visible in admin only. Cost: slightly less precise numbers. | **Yes: it changes a privacy rule** |
| C3 | n = distinct verified profiles | The rule as written lets one person with repeated rows unlock a cell (section 5) | Clarification |
| C4 | **Reverse paths ranked by observed full-path counts, not the product of edge probabilities** | Π P(next \| current) is a Markov-chain estimate. It can rank highly a route that no one actually took: A→B is common and B→C is common, but the people who did A→B never went on to C. On a "how to become" page that's a factual error, and it can't be privacy-checked because no "people who took this route" count exists. Instead the recompute job counts each person's actual sequences (up to 4 hops) and requires n ≥ 5 on the whole path. The spec's P(path) stays as the tie-breaker and orders the "unusual but real" list. The spec's synthetic-graph test still applies. | Yes |
| C5 | Age-attestation columns | §14.7 needs them and §13 has none | Clarification |
| C6 | Postgres-backed rate limiting | Avoids adding Redis or a paid service | Clarification |

## 8. Build phases (spec §19): confirmed

| Phase | Main task cards | Needs from you |
|---|---|---|
| 1 Foundation | Next.js scaffold (config, CTO-written), `schema.ts`, migrations, PGlite test harness, `privacy.ts` (~25 tests), `verify.ts` with a dev email transport (logs to console) | Nothing |
| 2 Taxonomy & ingestion | ~150-org seed JSON with groups, schools with OPEIDs (federal list), PSEO ingest (variable names checked on `/variables.html` first), J2J ingest, admin data page | Free Census API key |
| 3 Submission (F1) | Multi-step form, fuzzy autocomplete, LLM normalization + review queue, 300 synthetic fixtures | Nothing |
| 4 Aggregates + F2 | `recompute.ts`, exits pages, Sankey | Nothing |
| 5 F3 + F4 + sitemap | Plan B pages, reverse paths, sitemap | Nothing |
| 6 F5 + F6 | Matching, share cards | Nothing |
| 7 F7 + F8 | School dashboards, admin metrics | Nothing |
| 8 Hardening | Playwright e2e, rate limits, Lighthouse > 90, README | Supabase, Vercel and email-provider accounts (I'll ask) |

**How the work splits.** I write every test and card. Workers write the implementations. I review line by line `schema.ts`, `privacy.ts`, `match.ts`, `scoring.ts`, `paths.ts` and `verify.ts`. Each phase ends with the full unit suite plus e2e and a five-line summary to you.

**Throughput.** The worker runs at about 4 tokens/s on this CPU, so expect 10–30 minutes per card, unattended. Cards stay one function or one file each. I'll report real per-card times in `BUILD_LOG.md`.
