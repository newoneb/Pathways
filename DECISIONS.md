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

**D-035 · 2026-12-01 · The directory comes from open and official lists, not from model memory.** Eli asked for 10K+ universities and 10K+ companies. A model-written list of that size would contain merged, closed and misspelled firms. So:
- Universities: Hipo's university-domains-list (MIT), 10,255 schools in 200 countries, bundled in `db/seed/universities.json` with its license in `db/seed/LICENSES.md`.
- Companies: SEC EDGAR listed companies (exchange-listed only; SIC 6189/6722/6726/6770 funds, trusts and SPACs skipped) and FDIC active banks.
- U.S. colleges: NCES IPEDS (degree-granting, active), adding OPEIDs and admission-rate tiers.
- Knowledge is used only where it is reliable and the official lists have gaps: 964 well-known private firms in `db/seed/firms.json` (PE, hedge funds, trading, VC, boutiques, consulting, law, major employers, agencies, nonprofits). Uncertain entries were removed; admins can correct types.
- Curated entries win. List entries merge into them by name, alias or a normalized key (legal suffixes and bank words stripped) and only fill in ticker, location and website. Same-name banks get their town in the name.

**D-036 · 2026-12-01 · Official lists load during the Netlify build** (`npm run db:import`). SEC, FDIC, NCES and Wikidata are unreachable from both Claude's sandbox and the shell on Eli's Mac, while Netlify's build machines have open internet. Each source refreshes at most every 30 days (tracked in `data_imports`). A failure is logged and recorded, and never fails the deploy. Parsers are tested on fixtures shaped like the documented formats; the first real run is the first production deploy. The zip reader uses `node:zlib` (no new dependency).

**D-037 · 2026-12-01 · Redesign: the data desk** (`DESIGN.md`, `PRODUCT.md`). Done at Eli's request "using impeccable.style and tasteskill.dev".
- Impeccable (Apache-2.0) supplied the method: mode by surface, a world derived from the audience, and the craft floor's bans (no eyebrow labels, card grids, side stripes, gradient text, beige grounds, italic display serif).
- Taste Skill (MIT) supplied the copy rules (no slop words or stat strips) and quiet hover/press motion. Its one-section-per-screen marketing structure and photo rules don't fit a data product, so they weren't used.
- Neither tool's CLI or binaries were run; their guidance was read and applied by hand.
- Fonts: Newsreader and Libre Franklin, variable, self-hosted from the OFL packages with their licenses (`app/fonts`), extended-Latin on demand, no npm dependency added. Newsreader is not preloaded: preloading pushed the home page's first paint past 1.8s on slow 4G.
- Measured after the change: FCP/LCP 1.5–1.7s, TBT under 170ms, CLS 0 on six key pages.

**D-038 · 2026-12-01 · The privacy rules are the footnotes.** Every table carries notes 1–3, linking to `/privacy#note-1…3`: verified five-plus with ranges, rounded shares with complementary suppression, small-firm roll-up. The numbering is the same on every page.


**D-039 · 2026-12-01 · Email through Gmail (nodemailer).** Eli chose Gmail over Resend + a custom domain. Production sends through `smtp.gmail.com` with an app password (`GMAIL_USER`, `GMAIL_APP_PASSWORD`), about 500 messages a day. **New dependency: `nodemailer` 7** (plus `@types/nodemailer`), no transitive dependencies, loaded only on the server. Resend stays as a fallback. Every caller learns whether a message really went out; the submit and sign-in screens no longer claim an email was sent when it wasn't (the bug Eli hit: no provider was configured).

**D-040 · 2026-12-01 · The Career Decision Graph.** New tables: `consents`, `intentions`, `applications`, `application_events`, `conversations`, `offers`, `checkins`, `wrapped_cards`, `saved_links`, `ai_cache`, `cohort_facts`. Profiles gain `source`, `provenance`, `review_status`, `entered_by`, `updated_at`; users gain `reminders_opt_in`, `last_reminded_at`, `invite_code`. Migration 0002 only adds. Multiple cycles and transitions are natural: attempts and applications carry cycle years, positions are a sequence, and check-ins are dated by month. Every cohort feature reads `cohort_facts`, an anonymous snapshot (no user, email or profile ids) written by recompute, so public numbers move only hourly and in batches.

**D-041 · 2026-12-01 · Dates (approved by Eli).** The tracker stores exact dates, owner-only. Anything public uses months (application months, decision months), with K_MIN and every other rule still applied. Spec §14.4 amended.

**D-042 · 2026-12-01 · Recruiting Wrapped exception (approved by Eli).** Owner-only creation, every field opt-in, firm names off by default, a frozen copy of only the chosen fields, revocable. Card data is rebuilt on the server from the owner's own records; the client chooses fields, never values. Spec §14.3 amended.

**D-043 · 2026-12-01 · What counts as verified.** A self-reported record counts fully once its .edu or work email is verified (unchanged). Founder-entered and evidence-verified records also count fully: the founders collected them directly, with a consent record. Pending and rejected records never count.

**D-044 · 2026-12-01 · Review status.** Self-submissions are approved on arrival (anomalies still go to moderation flags, as before). Admins can mark any record pending, approved or rejected; only approved records enter the snapshot.

**D-045 · 2026-12-01 · Labels on every claim.** Observed data, self-reported, statistical estimate (with a 90% Jeffreys interval), AI suggestion, general guide and demo data are visibly labeled and explained at `/privacy#labels`. Demo data appears only where synthetic profiles are included, which is never on Netlify.

**D-046 · 2026-12-01 · CSV import is one row per person** (up to three jobs and two attempts) rather than one row per event, because Eli will fill it in a spreadsheet. A consent note is required per row. Preview checks every row (directory matching, GPA to band, duplicates by email and by school + class + major + first job) and writes nothing; commit re-validates on the server.

**D-047 · 2026-12-01 · Confirming a submission while signed in.** Without email, a submission could never be verified. A signed-in person (who proved they own the email) can now confirm their latest unverified submission on the account page; the effect is the same as clicking the emailed link (D-014).

**D-048 · 2026-12-01 · AI for Plan B Radar: Groq's free tier** (Eli asked for a free model). It uses the existing OpenAI-compatible settings (`LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`), so the same key also powers name matching. Only coarse inputs are sent; answers are parsed strictly (only listed tracks, percentages stripped), cached in `ai_cache`, and always labeled. Ranking itself is computed from observed data, so the page works fully with no AI key. Live job listings are not shown: there is no reliable source we may use without scraping.

**D-049 · 2026-12-01 · Multi-answer breakdowns count people.** When one person can fall in several rows (goals, reasons, months), the base is distinct people and each share is "of people"; there is no "everything else" row. Found when a school page said "50+ people" for a 20–49 cohort.

**D-050 · 2026-12-02 · Enrichment import (People Data Labs JSON).** Eli's plan is to build from authorized sources (his LinkedIn export, résumés, licensed enrichment) and only for contacts who agree. `/admin/enrichment` reads a PDL export and proposes one path per person; nobody is imported unless the admin ticks them and records how they agreed, plus a GPA band (PDL has none). Names and profile URLs are shown on the review screen only and are never stored. Full-time roles become positions; internships become successful recruiting attempts in the field the title names (cycle = the year before the internship), because the job list has no internship roles and counting internships as jobs would distort outcomes; club and campus roles and pre-college jobs are left out by default. Failures are never inferred. Records get `source = enrichment`, `provenance = founder_entered`, and a consent record that names the data source. Real exports never go in the repo; tests use invented people.

**D-051 · 2026-12-02 · Sign-in links survive email scanners.** On the live site, Eli's first click on a fresh sign-in link said "expired or already used": email providers (Gmail, Outlook Safe Links) open links in incoming mail to scan them, and the old link signed in on open, so the scanner used it up. Emailed links now open `/verify`, a page with one button; only the button's POST to `/api/auth/verify` uses the token. Links already sent to the old address are forwarded to the same page without being used. A second press by the browser the first press signed in goes straight through instead of showing "expired"; a POST from another site's origin is refused (no signing a visitor into someone else's account). Cost: one extra tap per sign-in.

**D-052 · 2026-12-02 · "GPA not known" for records an admin enters.** Eli's enrichment exports have 45 UChicago people and no GPAs, and the importer demanded a GPA band per person, which would have meant guessing. Founder entry, CSV import and the enrichment importer now accept "Not known" (CSV: blank or `unknown`); the enrichment review defaults to it. Such records count everywhere except GPA comparisons: they never match a GPA filter (exact or "within one band"), score zero on the GPA term in matching, and add nothing to GPA-split outcome tables. Self-submissions still require a band. Schema: `profiles.gpa_band` and `cohort_facts.gpa_band` became nullable (migration 0003, tested as an upgrade on Postgres 16 with existing data).

**D-053 · 2026-12-02 · People edit their own path.** `/account/path` now lists everything on your path. You can change the basics (school, graduation year, degree, major, GPA band), job years, how a recruiting attempt went, and an offer decision, and remove any job, attempt, offer or ambition; the add-something-new form sits below. Every change is scoped to the signed-in person's latest profile. Employer and job-title names are not edited in place: removing the job and adding it again sends the new name through the same matching (and review queue) as any submission. Contradictions are refused with a plain message (an accepted offer must have reached the offer stage; "got an offer" can't end in "no offer"). Changes reach the public numbers at the next hourly recompute.

**D-054 · 2026-12-02 · Enrichment import, fourth export.** Volunteering, judging, mentoring, tutoring, teaching-assistant and summer-camp roles are left out as side roles (a camp "Program Developer" had been read as a Big Tech software internship; "developer" alone no longer means software). Founding roles count as jobs, not internships. "Before college" is decided to the month (a June internship before a September start is pre-college), from the first university for transfer students (stays of six months or more that start after secondary school, never a graduate degree), or from the end of secondary school when the college lists no dates; anything still ongoing is never "before college". LinkedIn's combined "Venture Capital & Private Equity" label no longer picks VC by itself: the firm's name decides when it can (ventures/angels → VC; equity/credit/secondaries → PE), otherwise VC as before, flagged for a check. The review screen gets a field picker on every ticked internship and a second-major picker; a ticked internship with no field is refused rather than dropped. Several majors are all kept (first as main), with a nudge to check. Tested with invented people; re-reading Eli's first three files changed 32 of 524 items, all reviewed.

**D-055 · 2026-12-03 · More career paths and roles; automatic matching.** Eli's imports left 100+ names in the review queue (new employers, and common titles like Co-Founder, CFO, Managing Director, Financial Analyst, "Analyst, Credit Investments") and too few career paths to file people under. Career paths grow from 14 to 37 (asset management, equity research, growth equity, private credit, real estate, commercial banking, wealth management, family office, quant research, corporate finance, strategy & operations, chief of staff, startup founder and operator, data science, marketing, tech sales, accounting & audit, transaction advisory, public policy & government, academic research, teaching, actuarial & insurance); roles from 51 to 81 (C-suite, board member, PE analyst/principal/partner, IB managing director, VC analyst, portfolio manager, credit/investment/financial/research/data analysts, generic analyst/associate/VP/director/MD/partner, and more). Matching: an exact match to a specific role wins; then keyword rules, which read generic seniority titles ("Associate", "Partner") in light of the employer's kind; then a close directory match. Employers match ignoring legal suffixes ("Cowen Inc." = Cowen) and otherwise are added automatically, typed from an admin import's industry label (never a self-submission's) or from the name, marked `source = auto` and kept out of public search so a typed name is never shown to other visitors; the people behind them still count in totals of five or more. Only titles nothing explains reach the queue, and the admin page clears older queue entries with one button (then rebuilds the numbers). Spec §15 amended. Internship titles in imports map to the new paths (audit and tax internships now count toward Accounting & Audit).

**D-056 · 2026-12-03 · Live recruiting board.** `/live` lists, for the summer students are recruiting for now (summer after next from August), each firm's posted program (status, deadline, link: entered by an admin at `/admin/postings`, public facts) and what students tracking the same firm report: how many are tracking it, applied, got online tests, first rounds, superdays, offers. Student figures come from `stage_facts`, an anonymous table rebuilt by recompute (per firm, cycle, stage and month; no user ids), counting every signed-in person once; a later stage implies the earlier ones. Existing rules apply unchanged: a figure only at 5+ people, as a range, and months only (Eli's "exact dates private, months public"); whether to show week-level timing or 3-person thresholds is left for Eli to decide. A deadline in the past reads as closed. "Track" adds the firm to the person's applications as "interested"; signing in from the board returns to it. Differentiation from Trackr (openings and deadlines across thousands of roles): student-reported stages and outcomes. The tracker now files applications by internship summer ("Summer 2028"), like the board, and firms typed into it are matched or added so they count.

**D-057 · 2026-12-03 · Firm alerts.** "Alert me" on the board follows a firm; the daily email run (with the yearly reminders) sends one digest per person: firms that opened or changed since the last email, and, once per posting, firms closing within three days. Capped at 300 emails a run to stay under Gmail's daily limit; a signed one-click link stops all alerts; listed and removable on the account page. Moving past Gmail (e.g. Resend) would be a new account, so it's Eli's call when volume needs it.

**D-058 · 2026-12-03 · Club placement pages.** A signed-in person creates a club (name, optional school) and gets an invite link (`/c/<code>`); members join signed in, or add their path first and join when they confirm their email (cookie). The club page is the campus census over members with paths (same tables, same 5-person rule); membership is never shown, the member count is a range from 5, and the invite link is shown only to members. Club ids ride in the anonymous snapshot (`cohort_facts.club_ids`). A person can create at most five clubs.

**D-059 · 2026-12-03 · Free text instead of fixed dropdowns.** Goals ("I tried for", "aiming for", "what you went for", tracker goal, check-in alternative) and majors are typed in the person's own words with suggestions; a line underneath says where it's filed ("PE" → Private Equity, "econ" → Social Sciences). Matching lives in browser-safe modules (`lib/track-match.ts`, `lib/majors.ts`), shared with the importer. Offers accept a typed employer (matched or added, D-055). Fixed lists remain only where the answer is genuinely a scale (GPA band, stage, decision).

**D-060 · 2026-12-03 · Simpler homepage and navigation.** Home asks one question in three free-text fields (school, major, goal) and answers it on Career Twins; beside it, the live board's open firms. Navigation is four places: Live recruiting, Explore (a hub of every tool, by the question it answers), My applications, and Add your path. Firm search moved to Explore.

**D-061 · 2026-12-03 · The previous homepage comes back (supersedes D-060's homepage).** Eli preferred the fuller homepage: plenty of real information up front and a way to compare yourself straight away. Restored: the headline, firm search, the Career Twins compare box (now with free-text fields), "What are you deciding?" (now eight questions, adding who's recruiting now and club pages), exits by firm, Plan B, most-mapped schools, the trust notes and the add-your-path band. Added: a "Recruiting now" column from the live board. The four-item navigation and the Explore hub stay.

**D-062 · 2026-12-03 · Rare destinations get a name instead of "Other paths, combined".** Eli: seeing the top two destinations and then one "other" bucket hides the 3rd, 4th and 5th choices people actually came for. The 5-person rule is unchanged; what changed is where the rare ones are counted. A destination under five verified people now climbs a ladder (`lib/rollup.ts`): exact role → field (e.g. "Hedge funds and trading", "Corporate finance and strategy"; generic titles use the employer's kind, e.g. "Banks, various roles") → sector ("Finance", "Consulting, corporate and advisory", "Tech and startups", "Graduate school", "Law, medicine, research and public service"). Each group is shown once it alone reaches five; a group reads "…, other roles" or "Other finance" when a more specific row from it is also listed. Only what fits nowhere is left over, labeled "Everything else (each fewer than five people)", and shown only at five or more as before. Applied to exits pages, Plan B pages and the Radar, Career Twins, campus and club pages, and comparisons (single-answer breakdowns only; multi-answer ones count people, D-049). Tested, including 300 random breakdowns checked against the rule.

**D-063 · 2026-12-03 · Shareable "What happened when Plan A didn't work?" reports.** From the investor feedback: reports students want to post, not links to empty dashboards. `/reports/<school>/<goal>` (or `/reports/all/<goal>`) shows where people who tried for the goal and got no offer went instead (by field, D-062), the share who got an offer, the share who made it in later, and the share who'd choose the same path again, each under the usual rules. When a school has fewer than five verified people who tried and missed, the page says the school's own report isn't unlocked yet and shows similar schools (same tier), then all schools, always labeled as such; no counts below five are shown, so there's no "3 of 5" progress number. The card image (link preview, square, story) is drawn on the server from the same report, so a card can't carry invented numbers. Linked from school pages, Plan B pages and the sitemap.

**D-064 · 2026-12-03 · "Did anything here change what you plan to do?"** The investor wants evidence that people change real decisions. Result pages (Career Twins, comparisons, Plan B and the Radar, school pages, reports) ask it once: changed / confirmed / not really, with an optional note. Stored anonymously like the funnel counters (page kind, answer, note, time; no user id or IP), rate-limited by IP without storing it, notes admin-only. Migration 0005 (adds one table), tested as an upgrade on Postgres 16.

**D-065 · 2026-12-03 · Milestones page for the 90-day targets.** `/admin/milestones` shows, live and exact (admin only): verified contributors (self-added, email confirmed; founder entries counted separately), recorded applications, people with an unsuccessful recruiting attempt, weekly tracker retention (people who used their tracker one week and again the next, from application and alert timestamps already stored; no new tracking), the share of paths people added themselves rather than the team (plus how many came through invite links), schools with five or more verified contributors, clubs with five or more members, and the decision answers with notes. Targets: 500, 5,000, 150, 30%, 40%, 3.
