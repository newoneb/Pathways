# Decisions

One entry per decision: ID, date, what was decided, why.

**D-001 · 2026-11-29 · Workers run natively on the Mac and are driven through a file queue.**
Claude's shell on this computer is a sandboxed Linux VM. It can't use the Mac's hardware for inference or reach Ollama on localhost. So `scripts/runner.sh` runs in a Terminal tab on the Mac, Claude writes one-line job files to `.jobs/queue/`, and reads results from `.jobs/done/<id>.out`. The runner accepts only fixed job kinds (dispatch, run, install, commit, model, restart), never arbitrary shell.

**D-002 · 2026-11-29 · The small model is `qwen3.5:9b`, not `qwen3.5:8b`.**
There is no 8b tag. Qwen3.5's small sizes are 0.8b, 2b, 4b and 9b.

**D-003 · 2026-11-29 · On an Intel Mac with 32 GB+, recommend `qwen3.6:35b` over `qwen3.6:27b`.**
Ollama runs only on the CPU on Intel Macs. The 35b is mixture-of-experts (~3B parameters active per token), so it runs several times faster on a CPU than the dense 27b. setup.sh shows the choice and lets the user override it.

**D-004 · 2026-11-29 · The worker variant `exits-coder` is the base model plus a 32k context and Qwen's coding sampling preset.**
The preset is temperature 0.6, top_p 0.95, top_k 20, presence_penalty 0. The base model's default presence_penalty of 1.5 penalizes repeated tokens, and code repeats identifiers constantly. Aider also sends num_ctx 32768 on every request, so Ollama never silently truncates the prompt.

**D-005 · 2026-11-29 · dispatch.sh, not Aider, owns git and the test verdict.**
Aider runs with `--no-git`. dispatch.sh starts from a clean tree, reverts edits outside the card's `files:`, re-runs the card's test command itself, commits on PASS, and on FAIL saves the attempt as a patch and reverts it.

**D-006 · 2026-11-29 · Added devDependency `vitest` ^5.1.2 (spec §11).**
It needs Node 22.12+. TypeScript, Next.js and the rest of the stack come in Phase 1, after ARCHITECTURE.md is approved.

**D-007 · 2026-11-30 · Aider uses the git repo as its root; the worker's thinking is off.**
With `--no-git`, Aider took `lib/` as its root, so the model could write to wrong paths. Now Aider runs inside the repo with commits disabled (`--no-auto-commits --no-dirty-commits`), and dispatch.sh still owns git. On this 4-core Intel CPU the model generates ~4 tokens/s, so thinking costs minutes per pass. `reasoning_effort: none` makes LiteLLM send Ollama `think: false`. We can re-enable it for hard cards if quality suffers.

**D-008 · 2026-11-30 · ARCHITECTURE.md approved, including C1 (PGlite locally), C2 (banded counts and 5% shares on public pages) and C4 (reverse paths ranked by observed full-path counts).**

**D-009 · 2026-11-30 · Our own magic-link email verification instead of Supabase Auth.**
Tokens are 32 random bytes, and only their SHA-256 hash is stored. Sessions are HMAC-signed cookies (node:crypto). The flow works identically on PGlite and Supabase Postgres, adds no dependency or auth vendor, and makes Supabase plain Postgres. Adds the table `email_tokens`.

**D-010 · 2026-11-30 · Phase 1 dependencies:** next 16, react 19, drizzle-orm, @electric-sql/pglite, drizzle-kit, tailwindcss 4 with @tailwindcss/postcss, typescript **~6.0** and @types/*. Not TypeScript 7: it is the Go rewrite, and Next.js's type checking still relies on the JS compiler API. The test harness uses drizzle-kit's API to build each test database straight from `db/schema.ts`.

**D-011 · 2026-11-30 · GPA band values are ASCII** ("3.0-3.39", not the spec's en dash), and the UI formats them for display. Count bands are "5-9", "10-19", "20-49" and "50+".

**D-012 · 2026-11-30 · Scope moves.** The auth HTTP routes and email sending move to Phase 3 (with the submit UI). Phase 1 ships `lib/auth.ts`, tested on Postgres. The lint rule restricting table imports lands in Phase 4, with the first page that reads aggregates.

**D-013 · 2026-11-30 · The CTO wrote the rest of Phase 1 at Eli's request.**
The local worker passed T101 and T102 first try, but slowly: 14 and 17 minutes for one small function each. It was still on T104 after 77 minutes. Eli asked Claude to finish the phase directly, so T104 to T107 are CTO-written (L3) and checked against the same contract tests. Trade-off: faster progress, more Claude usage.

**D-014 · 2026-12-01 · Verification is per submission, not per email.**
`profiles.verified_at` is set only when that submission's own magic link is clicked (`email_tokens.profile_id`). Otherwise anyone could type a verified person's email and inherit their full weight. Verifying a submission replaces the user's other submissions.

**D-015 · 2026-12-01 · Deploy target is Netlify (Eli's request), not Vercel.**
Next.js runs on Netlify's Next.js runtime. Postgres comes via `DATABASE_URL` (Supabase or Netlify DB/Neon) with the `pg` driver. Hourly recompute runs as a Netlify scheduled function. Nothing is deployed without Eli's OK and accounts.

**D-016 · 2026-12-01 · Dependencies for Phases 2-8:** `pg`, `d3-sankey` (layout only, rendered as static SVG), `tsx` (scripts), `@playwright/test` (e2e), plus their types. Recharts is **not** used: bars are server-rendered HTML, so no chart JavaScript ships to phones (Lighthouse > 90).

**D-017 · 2026-12-01 · The "UI never touches tables" rule is enforced by `tests/architecture.test.ts`,** not an ESLint rule, so there's no lint dependency.

**D-018 · 2026-12-01 · Granularity.** Exits sources can be a firm or group (the spec's moat). Destinations and reverse-path steps are at role level (role family × org type, e.g. "PE associate at a PE firm"). That keeps cells large enough to clear k = 5 and identifies no destination firm.

**D-019 · 2026-12-01 · Schema additions:**
- slugs on schools, orgs, groups and roles; `tracks.target_family`; `users.pro_until`; `profiles.referral`
- `track_outcomes_agg.n_verified`
- the tables `node_stats_agg`, `school_stats_agg`, `school_track_agg`, `recompute_runs` and `daily_events` (anonymous counters only)
- `normalization_queue.position_id` and `normalization_queue.candidates`

**D-020 · 2026-12-01 · Synthetic data.** There are 300 deterministic profiles, flagged `is_synthetic`. They are included in dev and tests and excluded in production unless `EXITS_INCLUDE_SYNTHETIC=1`, which only e2e sets.

**D-021 · 2026-12-01 · F5 priors.** The attempt-outcome prior is the track-wide weighted share, and uniform if a track has no data: Census industries don't map to attempt outcomes. The destination prior is the population share. Census data appears in separate panels, always labeled.

**D-022 · 2026-12-01 · Anomaly-flagged submissions stay out of aggregates** until an admin dismisses the flag.

**D-023 · 2026-12-01 · Schools come from the College Scorecard file** (OPEID, with admission rate giving the tier bucket). The dev fixture schools carry no OPEIDs, so none are guessed.

**D-024 · 2026-12-01 · Census ingestion was written against the official variable lists** (`variables.html`). The live API isn't reachable from Claude's sandbox, so the geography and filter clauses are overridable (`PSEO_GEO`, `PSEO_EXTRA`). Verify on the first real run.

**D-025 · 2026-12-01 · From Phase 2 on, Claude builds directly at Eli's request (all tasks L3).** There are no worker task cards. Tests are still written alongside each module, and the critical modules are reviewed.

**D-026 · 2026-12-01 · The LLM is any OpenAI-compatible chat endpoint** (`LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`), called with `fetch`. It only ranks taxonomy candidates for a typed name (never sees emails). Without it, pg_trgm matching runs alone and uncertain names go to the admin queue. No SDK dependency.

**D-027 · 2026-12-01 · Email goes through Resend's HTTP API with `fetch`** (no SDK). Without `RESEND_API_KEY`, dev and e2e print the link and return it to the caller; production sends nothing and logs a warning.

**D-028 · 2026-12-01 · Rate limits live in Postgres** (`rate_limits`), so they hold across serverless instances: submissions 5 per hour per IP; sign-in links 10 per hour per IP and 3 per hour per email. The client IP comes from Netlify's `x-nf-client-connection-ip`. Responses carry basic security headers (nosniff, no framing, strict referrer, no camera/mic/geolocation).

**D-029 · 2026-12-01 · One database connection per process, kept on `globalThis`.** Next.js bundles each route separately, so a module-level variable gave every route its own PGlite instance on the same folder. Each had a private buffer cache: pages kept showing pre-recompute data (the e2e failure) and folders could be left corrupted. In production the same fix stops each route from opening its own `pg` pool.

**D-030 · 2026-12-01 · Netlify specifics.**
- Production deploys run `db:migrate` and `db:seed` (taxonomy only, idempotent) before `next build`; previews only build.
- The hourly job is a scheduled function that calls the token-protected `/api/recompute`, so cron, admin and e2e share one code path.
- `next.config.ts` bakes `EXITS_ON_NETLIFY` into the build. On Netlify, the e2e switches (`EXITS_E2E`, `EXITS_INCLUDE_SYNTHETIC`) are ignored, so a stray variable can't expose verification links, weaken cookies or show synthetic data.
- PGlite (27 MB) is excluded from the deployed functions; a missing `DATABASE_URL` fails loudly.

**D-031 · 2026-12-01 · E2E can run against real Postgres** (`E2E_DATABASE_URL`). It rebuilds the schema of a database whose name contains `e2e` or `test` with the node-postgres migrator, then runs the same suite. Verified on Postgres 16: 5/5 pass, and all 66 sitemap pages render.

**D-032 · 2026-12-01 · Mobile performance was measured without the Lighthouse package** (installing it was blocked in Claude's sandbox). Playwright drove Chrome with Lighthouse's mobile settings (Moto G-class viewport, 4× CPU slowdown, DevTools Slow 4G). On `/`, `/exits/evercore`, `/plan-b/investment-banking`, `/how-to-become/private-equity-associate`, `/search` and `/submit`: FCP = LCP 1.3–1.8 s, TBT 58–113 ms, CLS 0, about 165 KB transferred. All are in Lighthouse's "good" ranges. Confirm with PageSpeed Insights after the first deploy.

**D-033 · 2026-12-01 · `npm run dev` sets up a fresh local database on first run** (`scripts/dev-prepare.ts`): taxonomy, dev schools, synthetic profiles, recompute, in about 6 seconds. It never touches a database given by `DATABASE_URL`.

**D-034 · 2026-12-01 · Production Postgres is Supabase or Neon via `DATABASE_URL`, not Netlify's database.** This replaces the "Netlify DB/Neon" option in D-015. The Neon-based Netlify DB extension is deprecated, and new databases can't be created on it since April 2026. Its successor, Netlify Database (GA), needs the `@netlify/database` package. It applies migrations itself from `netlify/database/migrations` before publish, so this project's build-time migrate and seed steps would have to change. It runs on credit-based plans only. Switching later is possible and is Eli's call: one new dependency, the migrations moved, and seeding moved into a migration or a script.
