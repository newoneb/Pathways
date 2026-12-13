# Build log

One row per task. **Level** is how far a task had to escalate:
L0 = the local worker passed (including its own up to 3 fix passes) · L1 = card rewritten and re-dispatched ·
L2 = cheaper Claude subagent · L3 = the CTO (Claude) fixed it by hand.

## Step 1: Worker environment

| Task | What | Status | Level | Worker passes | Notes |
|---|---|---|---|---|---|
| S1 | Hardware report, Ollama, model, 32k context, Aider | done: Intel i7 4-core, 32 GB; qwen3.6:35b, 32k ctx verified; Aider 0.86.2 | — | — | CPU only, ~4 tok/s |
| S2 | dispatch.sh, runner.sh, cto.sh | tested in Claude's sandbox with a stub worker | — | — | |
| T000 | slugify() toy task: pipeline proof | PASS | L0 | 1 | 438s, thinking off |

## Phase 1: Foundation

All test contracts were checked against throwaway reference implementations in Claude's sandbox before dispatch (55/55 pass, tsc clean).

| Task | What | Status | Level | Worker passes | Notes |
|---|---|---|---|---|---|
| — | Next.js/Drizzle/PGlite scaffold, configs, test harness | CTO-written | — | — | config, not app code |
| T101 | lib/privacy.ts part 1 | PASS, reviewed | L0 | 1 | 863s. CTO review: added NaN guard + test |
| T102 | lib/privacy.ts complementary suppression | PASS, reviewed | L0 | 1 | 1017s. Correct, iterates to a fixed point |
| T104 | lib/verify.ts | PASS | L3 | — | worker still on it after 77 min; CTO wrote it at Eli's request (D-013) |
| T105 | db/schema.ts part 1 | PASS | L3 | — | CTO-written at Eli's request (D-013) |
| T106 | db/schema.ts part 2 | PASS | L3 | — | CTO-written at Eli's request (D-013) |
| T107 | lib/auth.ts | PASS | L3 | — | CTO-written at Eli's request (D-013) |

## Phase 2: Taxonomy & ingestion (CTO-built, D-025)

| Task | What | Status | Level | Notes |
|---|---|---|---|---|
| P2.1 | Schema additions + migration `0000` (pg_trgm) | PASS | L3 | D-019 |
| P2.2 | Taxonomy seed: 219 orgs (groups from 7 templates), 51 roles with SOC codes, 14 tracks, 23 metros | PASS | L3 | `db/seed/taxonomy.json` |
| P2.3 | School import from College Scorecard (OPEID, tier from admission rate) | PASS (unit-level) | L3 | run once with the downloaded CSV |
| P2.4 | PSEO + J2J ingestion (parsers unit-tested; network in scripts) | PASS (unit-level) | L3 | needs a free Census API key; D-024 |
| P2.5 | Admin data inspection | moved to Phase 7 (admin page) | — | |

## Phase 3: Submission flow (F1), normalization, synthetic data (CTO-built, D-025)

| Task | What | Status | Level | Notes |
|---|---|---|---|---|
| P3.1 | `lib/submit.ts`: validation, anomaly flags, one-transaction save, per-submission magic link | PASS | L3 | `tests/integration/submit.test.ts`; D-014, D-022 |
| P3.2 | `lib/normalize.ts` + `lib/llm.ts`: pg_trgm match, optional LLM suggestion, review queue | PASS | L3 | LLM is any OpenAI-compatible endpoint; D-026 |
| P3.3 | Email (Resend over HTTP, dev logs the link), sessions, unlock cookie, rate limits | PASS | L3 | D-027, D-028 |
| P3.4 | `/submit` 5-step form, `/login`, `/account` (one-click delete), auth API routes | PASS | L3 | e2e: submit in under 3 minutes |
| P3.5 | 300 deterministic synthetic profiles (`is_synthetic`, never shown in production) | PASS | L3 | D-020 |

## Phase 4: Aggregates job + F2 exits pages

| Task | What | Status | Level | Notes |
|---|---|---|---|---|
| P4.1 | `lib/recompute.ts`: transitions, paths, node stats, track outcomes, schools; one transaction | PASS, reviewed | L3 | `tests/integration/recompute.test.ts` |
| P4.2 | `lib/privacy.ts` safe distributions (k=5 distinct verified, complementary suppression, bands, 5% shares) | PASS, reviewed | L3 | critical module |
| P4.3 | `lib/scoring.ts`: shrinkage α=10, Beta 80% intervals, entropy optionality | PASS, reviewed | L3 | critical module |
| P4.4 | `/exits/[org]`, `/exits/[org]/[group]`: Sankey (static SVG), distribution, Census panel, give-to-get | PASS | L3 | small orgs roll up to type (<15 verified) |

## Phase 5: F3 Plan B + F4 reverse paths + sitemap

| Task | What | Status | Level | Notes |
|---|---|---|---|---|
| P5.1 | `/plan-b`, `/plan-b/[track]` with tier and GPA filters | PASS | L3 | page only above k |
| P5.2 | `lib/paths.ts` + `/how-to-become/[target]`: observed full paths first, Markov tie-break | PASS, reviewed | L3 | C4; critical module |
| P5.3 | `sitemap.ts`, `robots.ts`, search page + API | PASS | L3 | only pages with publishable data are listed |

## Phase 6: F5 matching + F6 share cards

| Task | What | Status | Level | Notes |
|---|---|---|---|---|
| P6.1 | `lib/match.ts`: §17.1 similarity, K=50, n_eff, priors | PASS, reviewed | L3 | critical module; D-021 |
| P6.2 | `/match`, `/share`, `/api/og` (next/og PNG), HMAC-signed share tokens | PASS | L3 | no identifying fields in a share |

## Phase 7: F7 school dashboards + F8 admin

| Task | What | Status | Level | Notes |
|---|---|---|---|---|
| P7.1 | `/schools/[school]`: outcomes, tracks, leaderboard (verified counts only) | PASS | L3 | |
| P7.2 | `/admin`: review queue, flags, taxonomy adds, anonymous daily counters, recompute now | PASS | L3 | every action re-checks admin |

## Phase 8: Hardening

| Task | What | Status | Level | Notes |
|---|---|---|---|---|
| P8.1 | Playwright e2e: search → exits → wall; submit → verify → unlock; submit ×5 → recompute → page; share card; verify banner | PASS 5/5 | L3 | also passes against real Postgres 16 (D-031) |
| P8.2 | e2e bug: each route bundle opened its own PGlite on one folder (stale reads after recompute) | FIXED | L3 | one connection per process on `globalThis`; regression test `tests/lib/db.test.ts`; D-029 |
| P8.3 | Rate limits (submit 5/h per IP; sign-in 10/h per IP, 3/h per email), security headers | PASS | L3 | D-028 |
| P8.4 | Mobile performance | PASS (proxy) | L3 | Lighthouse couldn't be installed here; lab metrics under Lighthouse's mobile throttling are all in the "good" range on 6 key pages (D-032) |
| P8.5 | Netlify: `netlify.toml`, hourly scheduled recompute, lean function bundle, e2e switches ignored on Netlify | PASS | L3 | simulated Netlify build passes with no database; D-030 |
| P8.6 | README (one-command local run, deploy, env vars, LLM swap), `.env.example`, first-run local seeding | DONE | L3 | D-033 |

**Status at end of Phase 8:** 126 Vitest tests and 5 Playwright tests pass; `tsc` clean; `next build` OK
(27 routes). All 66 sitemap pages render without errors against Postgres. Not deployed: waiting for Eli.

## Round 2: directory data and redesign (Eli's request, Dec 1)

| Task | What | Status | Level | Notes |
|---|---|---|---|---|
| R2.1 | Migration `0001`: school country, city, website, domains, IPEDS id, source; org source, external id, ticker, location; `data_imports`; trigram indexes | PASS | L3 | |
| R2.2 | 10,255 world universities (Hipo, MIT) and 964 curated firms, seeded idempotently | PASS | L3 | D-035 |
| R2.3 | SEC, FDIC and IPEDS importers, run monthly in the Netlify build, never fatal | PASS (fixtures) | L3 | first live run on the next deploy; D-036 |
| R2.4 | Search and name matching with 12K+ entries: curated first, indexed, countries labeled | PASS | L3 | |
| R2.5 | Redesign: data-desk system, self-hosted fonts, every page and component | PASS | L3 | screenshots at 1440 and 390; D-037, D-038 |
| R2.6 | Checks | PASS | L3 | 144 Vitest, 5 Playwright on PGlite and Postgres 16, 66 pages crawled, mobile lab metrics good |
| R2.7 | Search fix: stale answers no longer overwrite newer ones; edge caching; strict-then-fuzzy query (full names ~7ms) | PASS | L3 | e2e regression test reproduces the "UNINOVE" bug on the old code |
| R2.8 | Netlify cache keyed search and share images by path only (every query got one cached answer): shared caching off, browser-only | PASS | L3 | caused the wrong school results |
| R2.9 | Submit form: the floated "Attempt" and "Position" headings squeezed the fields into a narrow strip; headings now sit above the fields | PASS | L3 | every step screenshotted at 1440 and 390; 144 Vitest, 6 Playwright |

## Round 3: career intelligence platform (Eli's brief, Dec 1)

| Task | What | Status | Level | Notes |
|---|---|---|---|---|
| R3.1 | Email through Gmail (app password); submit and sign-in screens stop claiming an email was sent when it wasn't | PASS | L3 | D-039; root cause of "I never got an email": no provider was configured |
| R3.2 | Career Decision Graph: migration `0002` (consents, intentions, applications + events, conversations, offers, check-ins, Wrapped cards, saved links, AI cache, provenance, review status) and the anonymous `cohort_facts` snapshot | PASS | L3 | D-040; upgrade from 0001 with existing rows tested on Postgres 16 |
| R3.3 | Career Twins `/twins`: adjustable criteria, 1/3/5-year outcomes, ambition vs outcome, paths that did and didn't work, trajectories, pay, satisfaction, reliability, limitations, share link + card | PASS | L3 | widen-the-match only offers options that reach five |
| R3.4 | Offer comparison `/compare`: exits, transitions, pay, hours, promotion timing, satisfaction, mobility, goal reach, why people accepted or declined; offers and reasons collected in the form | PASS | L3 | firms under 15 compared as their industry |
| R3.5 | Campus Recruiting Census: school and class pages, goals, outcomes by goal, employers, ambitions, Plan B, timelines, pay range, trends, coverage milestones, invite link; `/schools` index | PASS | L3 | D-049 multi-answer tables count people |
| R3.6 | Admin: records list with review, record editing and deletion, consent records, founder entry (form in admin mode), CSV import with preview, validation and duplicate detection | PASS | L3 | D-043, D-044, D-046; import driven end to end in the browser |
| R3.7 | Recruiting tracker `/tracker`: one-tap stages, networking log (no names), referrals, offer decisions, funnel, cohort benchmarks, bottleneck hints; progressive profile (`/account/path`), account hub | PASS | L3 | D-041, D-047 |
| R3.8 | Plan B Radar: ranked from observed pivots and interests; employers, timing, where it leads; AI text (Groq free tier) labeled and cached, page works without it | PASS | L3 | D-048 |
| R3.9 | Satisfaction check-ins and the public index by industry, role, employer, university; opt-in yearly reminder emails with one-click stop | PASS | L3 | daily scheduled function `reminders.mts` |
| R3.10 | Recruiting Wrapped: opt-in fields, live preview, share link, LinkedIn/story/square images, take-down | PASS | L3 | D-042 |
| R3.11 | Homepage around the central question, navigation, labels on every claim, privacy page (labels, method, new rules), sitemap with class pages and comparisons, invite links, `/match` → `/twins` | PASS | L3 | D-045; spec §14 amended with Eli's approvals |
| R3.12 | Checks | PASS | L3 | 160 Vitest (16 new), 8 Playwright (2 new) on PGlite and Postgres 16; every new page screenshotted at 1440 and 390, no errors, no sideways scroll |
| R3.13 | Enrichment import `/admin/enrichment`: People Data Labs JSON → reviewed, consent-gated paths (internships → attempts, club roles out, business schools → universities, major synonyms) | PASS | L3 | D-050; 163 Vitest (3 new), 8 Playwright; previewed with Eli's 37-person file, nothing imported |
| R3.14 | Enrichment import fixes from the second export: provider glitch "schools" skipped, current full-time roles kept as jobs, programs and scholarships left out, industry-only guesses limited to finance and consulting | PASS | L3 | 4 enrichment tests; both of Eli's files previewed, nothing imported |
| R3.15 | Enrichment import fixes from the third export: hyphenated university names, abbreviations (UCL, UCLA, NYU, LSE), degree-less universities, estimated grad years flagged, firm-type fields for plain "Summer Analyst", fellowships/memberships/audit roles left out | PASS | L3 | 164 Vitest; all three files previewed (80 people), nothing imported |
| R3.16 | Live fix: sign-in links were used up by email scanners before the person clicked. Links now open a page with a "Sign in to Exits" button; only the button signs in; old links forwarded; double press and cross-site posts handled | PASS | L2 | D-051; 167 Vitest (3 new), 8 Playwright (3 updated for the button), checked by hand against a production build |
| R3.17 | "GPA not known" for admin-entered records (founder entry, CSV, enrichment import); unknowns excluded from every GPA comparison; migration 0003 | PASS | L3 | D-052; 3 new tests; upgrade from 0002 with data tested on Postgres 16 |
| R3.18 | Edit your own path at `/account/path`: basics, job years, attempt stage/result, offer decision, remove any item, add new below | PASS | L3 | D-053; 178 Vitest (8 new), 9 Playwright (1 new) on PGlite and Postgres 16; screenshotted at 1440 and 390, no sideways scroll |
| R3.19 | Enrichment import fixes from the fourth export: side roles (volunteer, camp, judge, TA) left out, founding roles as jobs, month-precise "before college" (transfers, no-date colleges, ongoing roles), PE/VC label by firm name and flagged, field and second-major pickers in review | PASS | L3 | D-054; 6 enrichment tests (2 new); all four files previewed (86 people, 78 with something to import), nothing imported |
| R3.20 | 37 career paths (+23), 81 roles (+30); title rules using the employer's kind; employers matched without legal suffixes or added automatically (out of public search); one-click clearing of the old review queue | PASS | L3 | D-055; spec §15 amended at Eli's request; 187 Vitest (7 new), 9 Playwright; every title in Eli's queued list now matches a role and every employer is matched or added |
| R3.21 | Live recruiting board (`/live`, `/admin/postings`): posted status and deadlines plus student-reported stages (5+ people, months), Track and Alert buttons | PASS | L3 | D-056; migration 0004 (only adds), upgrade with data tested on Postgres 16 |
| R3.22 | Firm alerts: daily digest (opened, closing in 3 days), one-click stop, account list | PASS | L2 | D-057 |
| R3.23 | Club placement pages: create, invite link, join (signed in or after adding a path), placements report | PASS | L3 | D-058 |
| R3.24 | Free-text goals and majors everywhere (filed-under hint), typed employers for offers, clear quick-profile errors; tracker filed by summer | PASS | L2 | D-059 |
| R3.25 | New homepage (one question, live firms), 4-item navigation, Explore hub | PASS | L2 | D-060; 197 Vitest (10 new), 10 Playwright (1 new) on PGlite and Postgres 16; screenshots at 1440 and 390 |
| R3.26 | Previous homepage restored with the compare box and a "Recruiting now" column | PASS | L2 | D-061 |
| R3.27 | Named groups replace "Other paths, combined" across exits, Plan B, Radar, Twins, campus, clubs and compare | PASS | L3 | D-062; privacy rule unchanged, 300-case random check |
| R3.28 | Shareable Plan B report pages and card images, school fallback to similar schools | PASS | L3 | D-063 |
| R3.29 | "Did this change your plans?" prompt, anonymous; migration 0005 | PASS | L2 | D-064; upgrade from 0004 with data tested on Postgres 16 |
| R3.30 | Admin milestones page for the investor's 90-day targets | PASS | L2 | D-065; 208 Vitest (11 new), 11 Playwright (1 new) on PGlite and Postgres 16; screenshots checked |
| R3.31 | Industries beyond finance: 23 employer types, 94 career paths, 183 roles, 1,461 curated firms, 12 rollup sectors, `/careers` directory | PASS | L3 | D-066; migration 0006 (adds enum values, tables and columns only) |
| R3.32 | CMS hospitals and O*NET titles as public datasets; SEC types re-read; footer attribution | PASS | L3 | D-067 |
| R3.33 | Hourly opening watcher (community list, five job-board APIs, Greenhouse discovery with a name check), `/admin/sources`; board search finds any firm, opens on the fuller summer, one line per role, field-only postings | PASS | L3 | D-068; live run against the real list: 2,124 U.S. openings at 643 firms in under a second, filed by path and spot-checked |
| R3.34 | Club names from a list, duplicates linked instead of created | PASS | L2 | D-069 |
| R3.35 | Checks | PASS | L3 | 232 Vitest (24 new), 12 Playwright (1 new, 1 extended) on PGlite and Postgres 16; migration 0006 upgrade from GitHub's version (0005, 300 people, an admin posting) on Postgres 16 keeps every row and re-types firms; screenshots at 1280 and 390 |
| R3.36 | Clubs section on Your path: pick or add a club, matched to the club's page at your school; copy on account, club and create-club pages | PASS | L2 | D-070 |
| R3.37 | Import finds student clubs, joins or starts their pages, never counts a club as a job or internship; re-upload adds clubs to people already imported and flags club items on their records | PASS | L3 | D-070; run against the 86-person exports Eli shared: 18 clubs found for 21 people (names never shown) |
| R3.38 | Checks | PASS | L3 | 238 Vitest (6 new), 12 Playwright (1 extended) on PGlite and Postgres 16; screenshots of Your path and the import review with invented people |

## Round 4: Aheadways brand (Eli's brand kit, Dec 4)

| Task | What | Status | Level | Notes |
|---|---|---|---|---|
| R4.1 | Brand files: compact and wide lockups traced to SVG from the kit's PNGs, arrow redrawn exactly; favicon, icon, Apple icon, default link preview | PASS | L3 | D-071; traces within 1% of the originals |
| R4.2 | Inter replaces Newsreader and Libre Franklin; Ivory, Evergreen, Charcoal, Muted and Growth tokens; greys retuned for Ivory; sentence-case table heads | PASS | L3 | D-071 |
| R4.3 | Masthead wordmark (160 px on phones, sign-in in the menu row); Evergreen footer band with the primary line | PASS | L3 | |
| R4.4 | The name in copy, titles, emails, cards and downloads; e2e sign-in button renamed | PASS | L3 | descriptive "exits" kept |
| R4.5 | Card images on Evergreen with Inter inlined, wordmark and arrow; Wrapped themes recolored, stored keys kept | PASS | L3 | share, Wrapped and report routes |
| R4.6 | Checks | PASS | L3 | 238 Vitest, 12 Playwright on PGlite (no schema change); typecheck; production build; screenshots at 1440 and 390 of home, careers, Plan B, Evercore, report, submit, live, privacy, explore; no errors, no sideways scroll |
| R4.7 | Launch-play tags: `?via=` first-tag cookie, `profiles.via` (migration 0007), the site's own links tagged, "Where contributors came from" on the milestones page, privacy rule | PASS | L3 | D-072; upgrade from 0006 with data on PGlite |
| R4.8 | Resend without `EMAIL_FROM` no longer sends as exits.fyi | PASS | L3 | D-072 |
| R4.9 | Checks | PASS | L3 | 244 Vitest (6 new), 13 Playwright (1 new, 1 updated for the tagged club link) on PGlite; typecheck; production build; milestones page screenshotted signed in as an admin |
| R4.10 | aheadways.com: `SITE_URL` in the README and the steps to put the site on the domain (Netlify DNS, or the records for external DNS) | PASS | L3 | README step 8 |
| R4.11 | The header's sign-in state stays right across tabs and page moves; `/login` sends signed-in people on | PASS | L3 | D-073; reproduced on a production build first |
| R4.12 | A 6-digit code in every sign-in and verification email, typed on the page that asked; migration 0008 | PASS | L3 | D-073 |
| R4.13 | Checks | PASS | L3 | 251 Vitest (7 new), 15 Playwright (2 new) on PGlite; typecheck; production build; the reported sequence re-run on a fresh server; 0008 applied to the dev database with its data |
| R4.14 | Demo cohort: 50 universities, 20 paths, careers simulated stint by stint (Plan A or B, satisfaction, promotions, switches, retries, competitive moves), tuned to BLS, LinkedIn, Deloitte, HBS, AAMC, LSAC, NSF and TFA figures | PASS | L3 | D-074; calibration table there |
| R4.15 | Demo mode: `site_settings` (migration 0009), the band on every page, "Demo data" tags on card images, milestones never count made-up people, admin panel (load per school with progress, show or hide, delete) and `npm run demo` | PASS | L3 | D-074 |
| R4.16 | Stage facts no longer count made-up trackers when demo data is off; cohort and board queries sliced under Postgres's parameter limit | PASS | L3 | D-074 |
| R4.17 | Checks | PASS | L3 | 258 Vitest (7 new), 15 Playwright on PGlite; typecheck; production build; the admin panel clicked through on a production-mode server (5,000 loaded and shown in 11 s, band on, taken out, band off, deleted, no page errors); the band now reads its state fresh on each page, after a cached copy lagged a switch by up to 15 s |
| R4.18 | Egress: hourly recompute skips unchanged inputs (fingerprint in Postgres, retry backoff), SQL-side filtering and no second read for the snapshot, compressed snapshot (`cohort_snapshots`, migration 0010), sitemap page keys, 5-minute board cache, atomic and resumable demo loads, demo firms matched by name when the slug differs | PASS | L3 | D-075; 12 new Vitest in `tests/integration/egress.test.ts` |
| R4.19 | Where people went: fields with employers and roles inside, how each went (years, satisfaction, pay, hours, next fields), Plan B "led back to the goal" ranking, people-like-me filters (tier, major, GPA, goal) and opening a field, on firm, group, rolled-up, Plan B, school and class pages; from the cohort snapshot, no new tables | PASS | L3 | D-076; 16 new Vitest (`tests/lib/breakdown.test.ts`, `tests/integration/breakdown.test.ts`); production build; pages checked on a production server with the demo cohort |
