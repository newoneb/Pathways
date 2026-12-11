# Aheadways

(Called Exits until D-071; the repository is still Pathways.) Where people actually go after a firm, a failed recruiting attempt, or a school — built only from
verified, anonymized paths, and shown only as aggregates of 5 or more people.

- **/exits/[firm]**: where people go after a firm or group (Sankey + banded distribution)
- **/plan-b/[track]**: where people went after not getting into a track
- **/how-to-become/[role]**: the routes people took into a role
- **/match**: people with your profile (school tier, major, GPA band, interests) and where they ended up
- **/schools/[school]**, **/search**, **/submit** (give-to-get), **/account** (delete everything), **/admin**

The spec is `EXITS_SPEC.md`, the architecture is `ARCHITECTURE.md`, the visual system is `DESIGN.md`
(with product context in `PRODUCT.md`), decisions are in `DECISIONS.md`, and the build history is in
`BUILD_LOG.md`.

## Run it locally (one command)

Requires Node 22.12 or newer.

```bash
npm install && npm run dev
```

Open http://localhost:3000. No database server or keys are needed: the app uses PGlite, an in-process
Postgres stored in `.data/pglite`. The first `npm run dev` creates it and loads the taxonomy, 21 sample
schools, the curated firm list, 10,000+ world universities and 300 **synthetic** profiles so every page
has data. Synthetic profiles are never shown in
production. Verification emails are printed to the terminal in dev (`[email:dev] …`); click the link there.

To start over: `rm -rf .data/pglite && npm run dev`.

## Tests

```bash
npm test                 # unit + integration (Vitest, real Postgres engine via PGlite)
npm run typecheck
npm run build && npm run e2e                                   # end-to-end, local PGlite
E2E_DATABASE_URL=postgres://user@host/exits_e2e npm run e2e    # end-to-end against real Postgres
```

E2E needs a browser once: `npx playwright install chromium` (or set `PW_CHROME_PATH` to an installed
Chrome). The Postgres variant drops and rebuilds the schema of the database you point it at, so it
refuses any database whose name doesn't contain `e2e` or `test`.

## Deploy to Netlify

Nothing below has been run yet; it needs your accounts.

1. **Database.** Create a Postgres database on [Supabase](https://supabase.com) or [Neon](https://neon.tech)
   (both have free tiers) and copy its *pooled* connection string: on Supabase the transaction pooler
   (port 6543), on Neon the host containing `-pooler`. `pg_trgm` is enabled by the first migration.
   Netlify's own *Netlify Database* isn't wired up: it applies migrations itself from
   `netlify/database/migrations` and needs the `@netlify/database` package (see DECISIONS.md D-034).
2. **Site.** In Netlify, *Add new site → Import an existing project* and pick this repository. Netlify
   detects Next.js; `netlify.toml` already sets the build. Node 22 is pinned there.
3. **Environment variables** (Site configuration → Environment variables). Required:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | the Postgres connection string |
   | `SESSION_SECRET` | 32+ random characters (`openssl rand -base64 32`) |
   | `SITE_URL` | `https://aheadways.com` (no trailing slash) |
   | `RECOMPUTE_TOKEN` | random token (`openssl rand -hex 24`) used by the hourly job |
   | `RESEND_API_KEY`, `EMAIL_FROM` | magic-link email via [Resend](https://resend.com); `EMAIL_FROM` must be a verified sender domain |

   Optional: `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` (name normalization, below), `CENSUS_API_KEY`
   (Census ingestion), `DB_POOL_MAX` (default 3). `.env.example` documents each one.
4. **Deploy.** A production deploy runs
   `npm run db:migrate && npm run db:seed && npm run db:import && npm run build`: migrations, the
   curated taxonomy and firms, the world universities list, then the official U.S. lists (below).
   Everything is idempotent. Deploy previews only build; give them their own `DATABASE_URL` if a
   preview changes the schema.
5. **Check the import.** The first production deploy log shows lines like
   `[import] sec: 6512 rows added or updated`. A failed source prints `failed, continuing without it`
   and is retried on the next deploy; nothing else is affected.
6. **Census context (optional).** With a free key from https://api.census.gov/data/key_signup.html:
   `DATABASE_URL=… CENSUS_API_KEY=… npm run ingest:pseo`, and for Job-to-Job flows
   `DATABASE_URL=… npm run ingest:j2j -- path/to/j2jod_file.csv.gz` (download from https://lehd.ces.census.gov/data/).
7. **Admin.** Sign in once at `/login` on the live site, then:
   `DATABASE_URL=… npm run make-admin -- you@school.edu`
8. **Custom domain (aheadways.com).** In Netlify, *Domain management → Add a domain*, enter
   `aheadways.com` (Netlify adds `www.aheadways.com` with it). Then point the domain at Netlify, either way:
   - **Netlify DNS** (simplest for a new domain): pick *Set up Netlify DNS*, then replace the name servers at
     your registrar with the four Netlify lists. Copy any records you want to keep first (none, on a fresh
     domain). Both names then run through Netlify's CDN, and HTTPS is issued on its own.
   - **Keep your registrar's DNS:** `ALIAS`/`ANAME`/flattened `CNAME` for `@` → `apex-loadbalancer.netlify.com`,
     or, if your registrar has none of those, `A` for `@` → `75.2.60.5`; and `CNAME` for `www` →
     `<your-site>.netlify.app`. Delete any other `A` or `AAAA` records at `@` (parking pages). Netlify
     recommends `www` as the primary domain in this setup.

   Then set `SITE_URL` to the primary address and redeploy, so email, share links, the sitemap and link
   previews use it. DNS can take up to a day; *Domain management* shows when DNS is verified and HTTPS is
   ready. People signed in on the old `netlify.app` address sign in once more on the new one.
9. **Demo data (optional, D-074).** On `/admin`, *Demo data* loads made-up students at 50 universities
   (200 per school suggested) and puts them in the numbers, with a "Demo data" band on every page; the same
   panel takes them out again or deletes them. From a terminal: `DATABASE_URL=… npm run demo -- load
   --per-school=200`, `… demo -- off`, `… demo -- delete`. They never count in the milestones.

**Hourly recompute.** `netlify/functions/recompute.mts` is a scheduled function (`@hourly`, published
deploys only). It calls `POST /api/recompute` with `RECOMPUTE_TOKEN`. Public pages read only the
aggregate tables, so new submissions appear after the next run. To run it now:

```bash
curl -X POST -H "x-recompute-token: $RECOMPUTE_TOKEN" https://your-domain/api/recompute
```

or press *Recompute now* on `/admin`, or run `DATABASE_URL=… npm run recompute` from your machine.
Account deletion recomputes immediately, so a deleted path leaves the public numbers right away.

**Hourly openings watcher.** `netlify/functions/watch.mts` runs at :15 past each hour and calls
`POST /api/watch/run?step=list|boards|discover` with the same `RECOMPUTE_TOKEN`: the Pitt CSC & Simplify
internship list, employers' public job boards (Greenhouse, Lever, Ashby, SmartRecruiters, Workable),
then a search for more Greenhouse boards. Manage boards and run any step now at `/admin/sources` (D-068).

## What's in the directory

Search, autocomplete and the submission form recognize firms and schools from four sources. None of
them adds exit data: "where people went" only ever comes from verified submissions.

| Source | What | How it loads |
|---|---|---|
| `db/seed/taxonomy.json` + `db/seed/firms.json` | ~1,700 hand-picked firms across 23 kinds of employer (finance, real estate, consulting, accounting, law, health, tech, media, engineering, energy, government, nonprofits), typed and aliased | every deploy (`db:seed`) |
| `db/seed/universities.json` | 10,255 universities in 200 countries, from Hipo's MIT-licensed list | every deploy (`db:seed`) |
| SEC EDGAR | listed U.S. companies (NYSE, Nasdaq, Cboe) with industry from their SIC code; funds and SPACs skipped | deploy, monthly (`db:import`) |
| FDIC BankFind | every active FDIC-insured bank | deploy, monthly |
| NCES IPEDS | every active degree-granting U.S. college, with its federal OPEID and a selectivity tier from its admission rate | deploy, monthly |
| CMS Hospital General Information | U.S. hospitals, as health-system employers (public domain) | deploy, monthly |
| O*NET® 31.0 | occupations and job titles, used to place titles no rule recognizes (CC BY 4.0; credit in the footer) | deploy, monthly |

Hand-picked entries always win: a list entry with the same name (or a known alias) only fills in its
ticker, location or website. Refresh by hand with `DATABASE_URL=… npm run db:import -- --force`
(optionally `--only=sec|fdic|ipeds|cms|onet`). SEC asks automated clients for a contact; set
`DATA_CONTACT_EMAIL`, or it uses your `EMAIL_FROM` address. The College Scorecard importer
(`npm run import:schools`) remains as a manual alternative to IPEDS.

## Swapping the LLM

The LLM only suggests matches for free-text organization, group and role names that fuzzy matching
(`pg_trgm`) can't place with confidence. It never sees emails or anything identifying, and it is
optional: without it, uncertain names wait in the admin review queue.

Any provider with an OpenAI-compatible `POST {LLM_BASE_URL}/chat/completions` works:

| Provider | `LLM_BASE_URL` | `LLM_MODEL` (example) | `LLM_API_KEY` |
|---|---|---|---|
| Local Ollama (dev only) | `http://localhost:11434/v1` | `qwen3.5:9b` | — |
| OpenRouter | `https://openrouter.ai/api/v1` | any model id it lists | your key |
| OpenAI | `https://api.openai.com/v1` | a current small model | your key |

The code is in `lib/llm.ts` (the `defaultLlm()` suggester). To use a provider without an
OpenAI-compatible endpoint, replace that one function; callers only see `{ id, confidence }` suggestions.

## Privacy rules (enforced in code, tested)

- Public numbers come only from aggregate tables, rebuilt from raw submissions by the recompute job.
- A cell is shown only with **5+ distinct verified people**; complementary cells are suppressed so a hidden
  value can't be recovered by subtraction (`lib/privacy.ts`).
- Counts are shown as bands (5–9, 10–19, 20–49, 50+) and shares are rounded to 5%.
- Firms and groups with fewer than 15 verified people roll up to their type ("a bulge-bracket bank").
- Unverified submissions count at 0.25 weight and never on their own; flagged submissions count not at all.
- Verification is per submission (magic link), and `/account` deletes everything with one click.
- No scraping of LinkedIn or any site whose terms forbid it. Census data is labeled where shown.

## Layout

```
app/          pages and API routes (App Router)
components/   UI components (server-rendered charts, no chart library)
lib/          privacy, scoring, paths, match, recompute, queries, auth, submit…
db/           schema, migrations, seed data
scripts/      migrate, seed, recompute, imports, e2e/dev preparation
netlify/      scheduled functions: hourly recompute, daily reminders and alerts, hourly openings watcher
tests/, e2e/  Vitest and Playwright suites
```
