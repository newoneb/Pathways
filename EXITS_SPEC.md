# Exits (working name) — Whitepaper & Build Spec

> **For the AI coder:** This file is the single source of truth. Part 1 explains *why* the product exists and how it compounds; read it so your design choices serve the moat. Part 2 is the build spec: build it phase by phase, in order, and don't skip the acceptance tests. When something is ambiguous, choose the simplest option that keeps the data model intact and write the decision into `DECISIONS.md`.

---

# PART 1 — WHITEPAPER

## 1. The problem

Most students choose careers knowing only a handful of options. A finance-minded student thinks the world is "banking or consulting." A pre-med thinks it's "med school or nothing." They put everything on one path, and when it fails (a missed recruiting cycle, a rejection, a market downturn) they have weeks to find a Plan B they never researched.

The information they need exists, but it's scattered or locked up:
- **LinkedIn** shows individual profiles, not aggregate paths. Its Career Explorer matches on *skill similarity*, not on where people actually went.
- **Data vendors** (Lightcast, Revelio Labs) have real path data but sell it only to employers and universities.
- **Forums** (Wall Street Oasis, Reddit) have anecdotes, not data.
- **College outcome pages** show only successes. Nobody shows what happened to the people who *tried for X and didn't get it*.

The pain is getting worse. Entry-level postings are shrinking, a growing share of job changes are full career switches, and a large share of Gen Z say they've already changed their plans because of AI.

## 2. The product in one sentence

**Exits shows you where people like you actually ended up, including the ones whose Plan A didn't work out, so you can choose a path, or a Plan B, with real odds instead of guesses.**

## 3. Who it's for

1. **Primary (launch wedge):** college students on competitive tracks (IB, consulting, PE, tech, pre-law, pre-med), especially right after a recruiting setback.
2. **Secondary:** high school students choosing majors and colleges, and early-career people (0–5 years) considering a pivot.
3. **Later:** employers (to showcase their alumni exits) and universities (to benchmark outcomes).

## 4. Core innovations

1. **Attempts, not just outcomes.** Users record what they *tried for* and how it turned out ("recruited for IB → no offer → joined a Big 4 transaction advisory group → moved to corp dev"). LinkedIn only shows the winners, so this failure-and-pivot data exists nowhere else. **It's the central moat.**
2. **Reverse paths.** Pick an end state ("PE associate," "VC partner," "product manager at a top tech company") and see the most common routes people actually took to get there, including the unglamorous ones.
3. **"People like you" matching.** Enter your school, major, GPA band, interests and target. You get a distribution of outcomes for similar profiles, with honest uncertainty shown.
4. **Plan B pages.** These are auto-generated pages for every "I didn't get X" scenario: "Didn't get IB — where did people with your profile go?" They target high-intent search traffic at the moment of need.
5. **Optionality score.** For any role, the system measures how many doors it opens next (the entropy of where people go afterward), not just how much it pays.
6. **Firm and group granularity.** For example, "Evercore restructuring" vs. "Evercore M&A," not just "investment banking."

## 5. The moat

Each layer is hard to copy on its own, and together they compound:

| Layer | Why it's defensible |
|---|---|
| Attempt/failure data | Doesn't exist anywhere else; LinkedIn structurally can't collect it because profiles are self-promotional |
| Inputs linked to outcomes (school, GPA band, major) | LinkedIn has no GPA data; vendors don't link GPA to paths |
| Firm/group granularity | Requires a curated taxonomy and verified submissions |
| School chapters | Club partnerships are relationships, not code |
| SEO footprint | Thousands of programmatic pages that compound in ranking over time |
| Trust | Verified-but-anonymous, strict privacy thresholds; users only contribute if they trust you |

## 6. The flywheel

```
  Free, useful public pages (exits by firm, Plan B pages, reverse paths)
                    │  search + social traffic
                    ▼
  Visitors hit the give-to-get wall ("add your path to unlock full data")
                    │  submissions
                    ▼
  More paths → more cells pass the privacy threshold → more pages unlock
                    │                                    │
                    ▼                                    ▼
  Better matching & share cards              More indexable pages (SEO)
                    │                                    │
                    └──────────► more traffic ◄──────────┘
```

**Second loop (campus):** club leaders get a school dashboard ("UChicago: 412 paths mapped, 3rd nationally") → they push their members to submit → schools compete on coverage → more submissions.

**Third loop (social):** every user gets a shareable card ("People with my profile end up in…") → shares bring new users.

**Cold start:** at launch, gaps are filled with Census data (industry-level flows by college and major), clearly labeled as such. Before public launch, the founder seeds 500+ verified paths through finance and consulting clubs. Pages display only when they meet the privacy threshold, so the site never shows empty or identifying data.

## 7. Business model (phased)

1. **Phase 1 (0–12 months): free.** Optimize only for submissions and traffic.
2. **Phase 2: Pro for individuals (~$8–15/month or a seasonal pass).** It includes:
   - full "people like you" breakdowns
   - alerts when new paths match your target
   - paid coffee chats with verified people on your target path, with the platform taking a cut
3. **Phase 3: B2B.**
   - **Employers:** branded "where our alumni go" pages and access to talent who opted in.
   - **Universities:** outcome benchmarking dashboards.
   - **Data licensing:** aggregated, anonymized trends.

## 8. Competitive position

| Player | What they do | What they lack |
|---|---|---|
| LinkedIn Career Explorer | Skill-similarity suggestions | Real observed paths, failure data, GPA |
| Handshake | Jobs and recruiting network | Path exploration; increasingly focused on AI data work |
| OpenAI Jobs Platform | Candidate–employer matching | Exploration and honest odds |
| AI coaches (Blomma, Pelgo, Teal) | Chat-based coaching | A proprietary outcome dataset |
| Lightcast / Revelio | B2B path data | Consumers, attempts, GPA |
| WSO / Reddit | Anecdotes | Structure and data |

## 9. Key metrics

- **North star:** verified paths submitted per week.
- **Funnel:**
  - give-to-get conversion rate
  - percentage of pages above the privacy threshold
  - organic search sessions
  - share-card share rate
- **Coverage:** number of (school × target) and (firm × group) cells with n ≥ 5.

## 10. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Fake or joke submissions | .edu or work-email verification, anomaly detection, a moderation queue, and a "verified" weighting in aggregates |
| Re-identification of users | Hard k-anonymity threshold, GPA bands, rounded years, no public free text |
| LinkedIn or OpenAI copies it | They structurally can't collect failure data, and the campus network moat helps |
| Legal (data sourcing) | **No scraping of LinkedIn or any site whose terms forbid it.** Only user submissions plus public government data |
| Cold start | Census data fill, club seeding, and showing pages only above threshold |

---

# PART 2 — BUILD SPEC

## 11. Stack

- **Framework:** Next.js (App Router) + TypeScript
- **Database:** PostgreSQL (Supabase for hosting + auth; Docker Postgres locally)
- **ORM:** Drizzle
- **Styling:** Tailwind CSS
- **Charts:** Sankey via `d3-sankey` (rendered with React), bars and histograms via Recharts
- **Share images:** Next.js `ImageResponse` (Open Graph images)
- **Search:** Postgres full-text + `pg_trgm` for fuzzy firm and role names
- **LLM:** any OpenAI-compatible endpoint. In dev, a local Ollama model (Ollama exposes an OpenAI-compatible API at `http://localhost:11434/v1`); in production, any hosted OpenAI-compatible model. The base URL and model name live in env vars `LLM_BASE_URL` and `LLM_MODEL`.
- **Deploy:** Vercel + Supabase
- **Tests:** Vitest (unit), Playwright (end-to-end)

Keep dependencies minimal. No microservices. One repo.

## 12. Repo structure

```
/app                 Next.js routes (pages + API route handlers)
/components          UI components
/db
  schema.ts          Drizzle schema (source of truth)
  migrations/
  seed/              taxonomy + census ingestion scripts
/lib
  privacy.ts         k-anonymity + suppression logic (ALL aggregate reads go through here)
  match.ts           "people like you" algorithm
  paths.ts           transition graph + reverse paths
  scoring.ts         optionality, shrinkage, intervals
  llm.ts             LLM client (normalization only)
  verify.ts          email verification
/scripts             one-off jobs (recompute aggregates, sitemap)
/tests
DECISIONS.md
README.md
```

## 13. Data model

Use these tables; add columns only if needed and log the change in `DECISIONS.md`.

**Taxonomy (curated, seeded):**
- `schools` (id, name, opeid, state, tier_cluster)
  - `opeid` is the federal school ID, used to join Census PSEO data.
  - `tier_cluster` is an integer bucket for similarity grouping, not a public ranking.
- `orgs` (id, name, aliases[], type: bank|consulting|pe|hf|vc|corp|startup|gov|nonprofit|school|other, naics2)
- `org_groups` (id, org_id, name), e.g. Evercore → Restructuring
- `roles` (id, name, family: e.g. "investment banking analyst", soc_code nullable, seniority_level 0–5)
- `cities` (id, name, cbsa_code)
- `tracks` (id, name, e.g. "Investment Banking", "Management Consulting", "Med School", "Big Tech SWE"). Tracks are what people *aim for*.

**Users & submissions:**
- `users` (id, email, email_type: edu|work|personal, verified_at, created_at, is_admin)
- `profiles` (id, user_id, school_id, grad_year, degree_level, major_cip2, second_major_cip2 nullable, gpa_band: "<3.0"|"3.0–3.39"|"3.4–3.69"|"3.7–3.89"|"3.9+", interests[] (from a fixed list), visibility: always anonymous)
- `positions` (id, profile_id, org_id, org_group_id nullable, role_id, city_id nullable, start_year, end_year nullable, comp_band nullable, satisfaction 1–5 nullable, hours_band nullable, verified_level 0–2)
- `attempts` (id, profile_id, track_id, cycle_year, stage_reached: applied|interviewed|final_round|offer, outcome: offer_accepted|offer_declined|no_offer|withdrew, next_position_id nullable)
  - **This table is the moat. Make submitting attempts frictionless.**
- `moderation_flags` (id, target_type, target_id, reason, status, created_at)

**Public data (ingested):**
- `census_pseo_flows` (opeid, degree_level, cip_code, grad_cohort, naics2, census_division, y1_grads_emp, y5_grads_emp, y10_grads_emp)
- `census_pseo_earnings` (opeid, degree_level, cip_code, grad_cohort, y1_p25, y1_p50, y1_p75, y5_p50, y10_p50)
- `census_j2j_flows` (origin_naics2, dest_naics2, origin_cbsa nullable, dest_cbsa nullable, year_quarter, flows)

**Derived (recomputed by job, never written by users):**
- `transitions_agg` (from_node, to_node, n, median_years, n_verified)
  - A node is a `(role_family, org_type, org_id nullable, org_group_id nullable)` tuple.
- `track_outcomes_agg` (track_id, outcome, next_node, school_tier, gpa_band, major_cip2, n)

## 14. Privacy rules

These are non-negotiable, and every aggregate read goes through `lib/privacy.ts`:

1. **k-anonymity:** never display any cell with n < 5. Suppressed cells show "Not enough data yet — add your path to help unlock this."
2. **Complementary suppression:** if hiding one cell lets someone back it out (total minus visible cells), suppress the next smallest cell too.
3. **No individual paths are ever shown publicly.** Only aggregates.
   - *Amended 2026-12-01 (approved by Eli):* the one exception is Recruiting Wrapped. Only the owner can publish their own card, every field is opt-in (firm names off by default), the card is a frozen copy of just those fields, and revoking it disables the link and image.
4. GPA is stored only as bands, and years only as years. No exact dates, no free text on public pages.
   - *Amended 2026-12-01 (approved by Eli):* the private recruiting tracker may store exact dates, visible only to their owner. Anything public derived from them uses month and year, with every other rule here still applying.
5. **Small orgs:** if an org has fewer than 15 total submissions, roll it up to its org type for public display.
6. Users can delete their account and all their data in one click. Deletion triggers an aggregate recompute.
7. **Age:** browsing is open; accounts require age 13+; submissions require 18+ or current college enrollment.
8. Write a plain-English privacy page explaining all of this. It's a trust feature, so treat it as marketing.

9. *Added 2026-12-01:* public numbers are computed from an anonymous snapshot rebuilt by the recompute job (no user ids, emails or profile ids), never live from submissions.
10. *Added 2026-12-01:* every contribution carries a consent record. Founder-entered records require a note of how and when the person agreed.
11. *Added 2026-12-01 (approved by Eli):* AI may write labeled suggestions (Plan B Radar) from coarse, non-identifying inputs only. It never produces the statistics users see.

Write unit tests for every rule above.

## 15. Data ingestion

**Census PSEO (free; needs a Census API key in env `CENSUS_API_KEY`):**
- Flows endpoint: `https://api.census.gov/data/timeseries/pseo/flows`. Variables include `Y1_GRADS_EMP`, `Y5_GRADS_EMP`, `Y10_GRADS_EMP`, `NAICS`, `INSTITUTION`, `DEGREE_LEVEL`, `CIPCODE`, `GRAD_COHORT`.
- Earnings endpoint: `https://api.census.gov/data/timeseries/pseo/earnings`.
- Check the variable lists at `/variables.html` on each endpoint before writing the script; don't guess names.
- Coverage is partial (only partner institutions), so label it as such in the UI.

**Census Job-to-Job Flows (J2J):**
- Bulk origin–destination CSVs from the LEHD data page (`https://lehd.ces.census.gov/data/`). Follow the published J2J schema docs for file names and columns.
- Ingest industry→industry flows nationally and by metro area.

**Taxonomy seed:**
- Hand-curate the top ~150 finance, consulting and tech orgs with groups. Write them as a JSON file in `/db/seed`.
- Map roles to SOC codes where obvious.
- Schools come from the federal school list with OPEIDs.

**LLM normalization (the only LLM job in v1):**
- When a user types a firm, group or title not in the taxonomy, call the LLM to suggest the best taxonomy match, returned as strict JSON with a confidence score.
- If confidence is below 0.8, put it in an admin review queue. Never auto-create taxonomy entries.
  - **Amended 2026-12-03 at Eli's request (D-055):** employers not in the directory are added automatically (marked `source = auto`, kept out of public search), and job titles are matched by keyword rules that read generic titles in light of the employer's kind. Only names those can't answer go to the review queue. Roles and career paths are still only added by hand (in the taxonomy file or the admin editor).
- The LLM never writes to the database directly and never generates the statistics users see.

## 16. Features & acceptance criteria

### F1. Submit your path (give-to-get)
- Multi-step form: school & major → GPA band → interests → positions → **attempts** ("What did you try for? How did it go? What did you do next?").
- Target: under 3 minutes to complete. Autocomplete on firms and roles with fuzzy search.
- Verification by .edu or work email. Unverified submissions are stored but weighted at 0.25 in aggregates and excluded from n-counts for the privacy threshold.
- On completion, unlock the Pro-level views for 30 days and show the share card.
- **Acceptance:**
  - An end-to-end test completes a submission in one flow.
  - Aggregates update after the recompute job.
  - The test user's data is never visible individually.

### F2. Explore exits (by firm, group, role, track)
- Route: `/exits/[org]/[group?]`. It shows a Sankey of where people go after this org or group, with median years before leaving, top next roles, and the share that go to grad school.
- Free view: the top 3 destinations. Full view: requires a submission (give-to-get).
- **Acceptance:** cells with n < 5 are suppressed, and complementary suppression is verified by test.

### F3. Plan B pages
- Route: `/plan-b/[track]`, e.g. `/plan-b/investment-banking`. It shows where people who recorded `no_offer` for this track went next, filterable by school tier and GPA band.
- Server-render each page with unique titles and descriptions for search engines.
- **Acceptance:** pages exist for every track with at least 5 no-offer attempts, and the sitemap includes them.

### F4. Reverse paths
- Route: `/how-to-become/[role-or-track]`. It shows the top 5 most common paths into the target node, the median years for each path, and "unusual but real" paths (low frequency but at least 5).
- **Algorithm:** a backward search on the `transitions_agg` graph from the target node. Each path is scored by the product of transition probabilities, and paths are limited to 4 hops.
- **Acceptance:** a unit test on a synthetic graph returns the correct top paths in order.

### F5. "People like you" matching
- Input: school, major, GPA band, interests, target track.
- Output: an outcome distribution for similar profiles, shown with uncertainty intervals, not single numbers.
- See §17 for the math.
- **Acceptance:**
  - Results are deterministic for the same input.
  - An interval is always shown.
  - Results are suppressed when the effective sample size is below 5.

### F6. Share card
- After matching or submitting, generate an image: "People with my profile end up in: [top 3]." It includes no identifying fields, just a link to the site.
- **Acceptance:** the Open Graph image renders and the link previews correctly.

### F7. School dashboards (campus loop)
- Route: `/schools/[school]`. It shows paths mapped, coverage by track, a national rank by coverage, and an invite link for club leaders.
- **Acceptance:** the counts match the database, and the rank updates after the recompute job.

### F8. Admin
- Moderation queue (flags, low-confidence normalizations), a taxonomy editor, a manual trigger for aggregate recompute, and basic metrics (submissions per week, conversion, coverage).

### Out of scope for v1
Payments, coffee-chat marketplace, employer pages, mobile app. Design the schema so these are additive later.

## 17. Algorithms

Use exactly these formulas and document them in code comments.

**17.1 Similarity for "people like you."** For the query profile q and a submitted profile p:

```
sim(q, p) = w1·[school_tier(q) == school_tier(p)]
          + w2·[major_cip2(q) == major_cip2(p)]
          + w3·(1 − |gpa_band_idx(q) − gpa_band_idx(p)| / 4)
          + w4·Jaccard(interests(q), interests(p))
          + w5·exp(−|grad_year(q) − grad_year(p)| / 4)
```
Defaults: w = (0.25, 0.25, 0.2, 0.2, 0.1), stored in config.

Take the top K = 50 profiles by similarity, weighted by `sim × verification_weight`. The effective sample size is n_eff = (Σw)² / Σw². Suppress if n_eff < 5.

**17.2 Small-sample shrinkage.** Raw shares from small samples are noisy. Shrink each outcome share toward a prior:

```
p̂_o = (Σ w_i·[outcome_i = o] + α·π_o) / (Σ w_i + α)
```
- π_o is the prior: the track-wide share of outcome o, or the Census industry share when the track has no data.
- Default α = 10.

Show an 80% interval from a Beta posterior: Beta(α·π_o + successes, α·(1 − π_o) + failures).

**17.3 Optionality score.** For a node v, let q_j be the share of people at v whose next node is j:

```
Optionality(v) = −Σ_j q_j · log(q_j)  (Shannon entropy)
```
Normalize to 0–100 across all nodes with n ≥ 20. High entropy means the role opens many doors; low entropy means most people go to one place. Display it next to median comp band and satisfaction, but don't combine them into a single score. Users weigh the trade-offs themselves.

**17.4 Reverse path scoring.** P(path) = Π P(next | current) along the path, using `transitions_agg` counts. Rank by P(path), break ties by total n, and drop any path whose weakest edge has n < 5.

## 18. Pages & routes

```
/                         landing: search box ("Where do people from ___ end up?"), Plan B entry, match CTA
/exits/[org]/[group?]     F2
/plan-b/[track]           F3
/how-to-become/[target]   F4
/match                    F5
/submit                   F1
/schools/[school]         F7
/privacy                  privacy explainer
/admin                    F8 (admin only)
/api/...                  route handlers; all aggregate reads via lib/privacy.ts
/sitemap.xml              generated from pages above threshold
```

**Design direction:** clean, data-forward, a bit editorial. Think a financial-newspaper chart page, not a corporate dashboard. Fast on mobile, because most traffic will come from phones via social and search.

## 19. Build phases

Build in order. Each phase ends with its tests passing.

1. **Foundation:** repo, schema, migrations, auth with email verification, the privacy module with full unit tests.
2. **Taxonomy & ingestion:** seed the taxonomy; ingest PSEO and J2J; write an admin page to inspect the loaded data.
3. **Submission flow (F1)** with LLM normalization and the review queue. Write seed fixtures: 300 synthetic profiles for testing only, flagged and never shown in production.
4. **Aggregates job + F2 exits pages.**
5. **F3 Plan B pages + F4 reverse paths + sitemap.**
6. **F5 matching + F6 share cards.**
7. **F7 school dashboards + F8 admin metrics.**
8. **Hardening:**
   - Playwright end-to-end tests covering submit → recompute → page update
   - rate limiting on submissions
   - Lighthouse mobile score above 90
   - README with run, deploy, env vars, and how to swap the LLM

## 20. Definition of done (v1)

- A new visitor can search a firm, see privacy-safe exits, hit give-to-get, submit in under 3 minutes, and unlock full views.
- Plan B and reverse-path pages render server-side and are in the sitemap.
- No public page ever shows a cell with n < 5. This is proven by tests.
- Census-derived numbers are labeled with their source everywhere they appear.
- `README.md` lets a non-expert run it locally with one command and deploy it.
