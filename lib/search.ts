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

export async function search(db: Db, rawQuery: string, kinds: SearchKind[] = KINDS, limit = 8): Promise<SearchHit[]> {
  const q = rawQuery.trim().slice(0, 80);
  if (q.length < 2) return [];
  const prefix = `${q.replace(/[%_\\]/g, "")}%`;
  const want = (k: SearchKind) => kinds.includes(k);
  const parts = [];
  // Score: best of trigram similarity on the name/aliases, with a bonus for prefix matches.
  // Orgs: curated firms (with aliases) always compete and get a small lead; the ~15k list entries
  // are narrowed by the trigram index (% or prefix) first.
  if (want("org"))
    parts.push(sql`select 'org' as kind, o.id, o.name as label, o.type::text as sub, '/exits/' || o.slug as href,
      greatest(similarity(o.name, ${q}), case when o.source = 'curated' then coalesce((select max(similarity(a, ${q})) from unnest(o.aliases) a), 0) else 0 end)
        + case when o.name ilike ${prefix} or (o.source = 'curated' and exists (select 1 from unnest(o.aliases) a where a ilike ${prefix})) then 0.5 else 0 end
        + case when o.source = 'curated' then 0.15 else 0 end as score
      from orgs o where o.slug <> 'pending-review' and (o.source = 'curated' or o.name % ${q} or o.name ilike ${prefix})`);
  if (want("group"))
    parts.push(sql`select 'group' as kind, g.id, g.name as label, o.name as sub, '/exits/' || o.slug || '/' || g.slug as href,
      greatest(similarity(o.name || ' ' || g.name, ${q}), similarity(g.name, ${q})) + case when (o.name || ' ' || g.name) ilike ${prefix} then 0.5 else 0 end as score
      from org_groups g join orgs o on o.id = g.org_id`);
  // Schools: U.S. rows show their state, others their country (labelled below).
  if (want("school"))
    parts.push(sql`select 'school' as kind, s.id, s.name as label,
      case when s.country = 'US' then coalesce(s.state, '') else 'country:' || s.country end as sub, '/schools/' || s.slug as href,
      similarity(s.name, ${q}) + case when s.name ilike ${prefix} then 0.5 else 0 end + case when s.tier_cluster is not null then 0.05 else 0 end as score
      from schools s where s.name % ${q} or s.name ilike ${prefix}`);
  if (want("track"))
    parts.push(sql`select 'track' as kind, t.id, t.name as label, 'Plan B' as sub, '/plan-b/' || t.slug as href,
      similarity(t.name, ${q}) + case when t.name ilike ${prefix} then 0.5 else 0 end as score from tracks t`);
  if (want("role"))
    parts.push(sql`select 'role' as kind, r.id, r.name as label, 'How to become' as sub, '/how-to-become/' || r.slug as href,
      similarity(r.name, ${q}) + case when r.name ilike ${prefix} then 0.5 else 0 end as score from roles r where r.slug <> 'pending-review'`);
  if (parts.length === 0) return [];
  const union = sql.join(parts, sql` union all `);
  const result = await db.execute(sql`select * from (${union}) hits where score > 0.25 order by score desc, label asc limit ${limit}`);
  return rowsOf<SearchHit>(result).map((r) => ({ ...r, id: Number(r.id), score: Number(r.score), sub: subLabel(r) }));
}
