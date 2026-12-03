// Fuzzy search over the taxonomy (spec §11: Postgres full-text + pg_trgm). Taxonomy only:
// no personal data is ever searchable.
import { sql } from "drizzle-orm";
import type { Db } from "./db";
import { rowsOf } from "./db";
import { countryName, ORG_TYPE_LABELS, type OrgType } from "./taxonomy";

function subLabel(r: SearchHit): string {
  if (r.kind === "org") return ORG_TYPE_LABELS[r.sub as OrgType] ?? r.sub;
  if (r.kind === "school" && r.sub?.startsWith("country:")) return countryName(r.sub.slice(8));
  return r.sub;
}

export type SearchKind = "org" | "group" | "school" | "track" | "role";
export type SearchHit = { kind: SearchKind; id: number; label: string; sub: string; href: string; score: number };

const KINDS: SearchKind[] = ["org", "group", "school", "track", "role"];

/**
 * Two passes keep typing fast over 25k+ names. The strict pass matches names that start with
 * (short queries) or contain (longer ones) what was typed, which the trigram index answers in a
 * few milliseconds. Only when that finds too little (a typo, a word-order difference) does the
 * fuzzy pass score every trigram-similar name.
 */
export async function search(db: Db, rawQuery: string, kinds: SearchKind[] = KINDS, limit = 8): Promise<SearchHit[]> {
  const q = rawQuery.trim().slice(0, 80);
  if (q.length < 2) return [];
  const strict = await searchPass(db, q, kinds, limit, "strict");
  const typed = q.toLowerCase();
  if (strict.length >= Math.min(limit, 3) || strict.some((h) => h.label.toLowerCase().startsWith(typed))) return strict;
  const fuzzy = await searchPass(db, q, kinds, limit, "fuzzy");
  const seen = new Set(strict.map((h) => `${h.kind}:${h.id}`));
  return [...strict, ...fuzzy.filter((h) => !seen.has(`${h.kind}:${h.id}`))].sort((a, b) => b.score - a.score || a.label.localeCompare(b.label)).slice(0, limit);
}

async function searchPass(db: Db, q: string, kinds: SearchKind[], limit: number, mode: "strict" | "fuzzy"): Promise<SearchHit[]> {
  const clean = q.replace(/[%_\\]/g, "");
  const prefix = `${clean}%`;
  const contains = q.length < 4 ? prefix : `%${clean}%`;
  // Which list rows compete: strict = start/contains (indexed), fuzzy = trigram similarity.
  const listMatch = (col: ReturnType<typeof sql.raw>) => (mode === "strict" ? sql`${col} ilike ${contains}` : sql`(${col} % ${q} or ${col} ilike ${prefix})`);
  // Small taxonomies (tracks, roles, groups, curated firms) are always scored in the fuzzy pass;
  // in the strict pass they too must contain what was typed, so weak matches can't crowd out a
  // fuzzy fallback.
  const strictOnly = (cond: ReturnType<typeof sql>) => (mode === "strict" ? cond : sql`true`);
  const want = (k: SearchKind) => kinds.includes(k);
  const parts = [];
  // Score: best of trigram similarity on the name/aliases, with a bonus for prefix matches.
  // Orgs: curated firms (with aliases) always compete and get a small lead; the ~15k list entries
  // are narrowed by the trigram index (% or prefix) first.
  if (want("org"))
    parts.push(sql`select 'org' as kind, o.id, o.name as label, o.type::text as sub, '/exits/' || o.slug as href,
      greatest(similarity(o.name, ${q}), case when o.source = 'curated' then coalesce((select max(similarity(a, ${q})) from unnest(o.aliases) a), 0) else 0 end)
        + case when o.name ilike ${prefix} or (o.source = 'curated' and exists (select 1 from unnest(o.aliases) a where a ilike ${prefix})) then 0.5 else 0 end
        + case when o.source = 'curated' then 0.1 else 0 end
        + case when lower(o.name) = lower(${q}) then 1 else 0 end
        + case when o.name ilike ${contains} then 0.3 else 0 end as score
      from orgs o where o.slug <> 'pending-review' and o.source <> 'auto' and (
        ${listMatch(sql.raw("o.name"))}
        or (o.source = 'curated' and ${strictOnly(sql`exists (select 1 from unnest(o.aliases) a where a ilike ${contains})`)}))`);
  if (want("group"))
    parts.push(sql`select 'group' as kind, g.id, g.name as label, o.name as sub, '/exits/' || o.slug || '/' || g.slug as href,
      greatest(similarity(o.name || ' ' || g.name, ${q}), similarity(g.name, ${q})) + case when (o.name || ' ' || g.name) ilike ${prefix} then 0.5 else 0 end as score
      from org_groups g join orgs o on o.id = g.org_id where ${strictOnly(sql`(o.name || ' ' || g.name) ilike ${contains} or g.name ilike ${contains}`)}`);
  // Schools: U.S. rows show their state, others their country (labelled below).
  if (want("school"))
    parts.push(sql`select 'school' as kind, s.id, s.name as label,
      case when s.country = 'US' and coalesce(s.state, '') <> '' then s.state else 'country:' || s.country end as sub, '/schools/' || s.slug as href,
      similarity(s.name, ${q}) + case when s.name ilike ${prefix} then 0.5 else 0 end + case when s.tier_cluster is not null then 0.1 else 0 end
        + case when lower(s.name) = lower(${q}) or lower(s.name) = 'the ' || lower(${q}) then 1 else 0 end
        + case when s.name ilike ${contains} then 0.3 else 0 end as score
      from schools s where ${listMatch(sql.raw("s.name"))}`);
  if (want("track"))
    parts.push(sql`select 'track' as kind, t.id, t.name as label, 'Plan B' as sub, '/plan-b/' || t.slug as href,
      similarity(t.name, ${q}) + case when t.name ilike ${prefix} then 0.5 else 0 end as score from tracks t where ${strictOnly(sql`t.name ilike ${contains}`)}`);
  if (want("role"))
    parts.push(sql`select 'role' as kind, r.id, r.name as label, 'How to become' as sub, '/how-to-become/' || r.slug as href,
      similarity(r.name, ${q}) + case when r.name ilike ${prefix} then 0.5 else 0 end as score from roles r where r.slug <> 'pending-review' and ${strictOnly(sql`r.name ilike ${contains}`)}`);
  if (parts.length === 0) return [];
  const union = sql.join(parts, sql` union all `);
  const result = await db.execute(sql`select * from (${union}) hits where score > 0.25 order by score desc, label asc limit ${limit}`);
  return rowsOf<SearchHit>(result).map((r) => ({ ...r, id: Number(r.id), score: Number(r.score), sub: subLabel(r) }));
}
