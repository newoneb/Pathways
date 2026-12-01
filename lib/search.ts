// Fuzzy search over the taxonomy (spec §11: Postgres full-text + pg_trgm). Taxonomy only:
// no personal data is ever searchable.
import { sql } from "drizzle-orm";
import type { Db } from "./db";
import { rowsOf } from "./db";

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
  if (want("org"))
    parts.push(sql`select 'org' as kind, o.id, o.name as label, o.type::text as sub, '/exits/' || o.slug as href,
      greatest(similarity(o.name, ${q}), coalesce((select max(similarity(a, ${q})) from unnest(o.aliases) a), 0))
        + case when o.name ilike ${prefix} or exists (select 1 from unnest(o.aliases) a where a ilike ${prefix}) then 0.5 else 0 end as score
      from orgs o where o.slug <> 'pending-review'`);
  if (want("group"))
    parts.push(sql`select 'group' as kind, g.id, g.name as label, o.name as sub, '/exits/' || o.slug || '/' || g.slug as href,
      greatest(similarity(o.name || ' ' || g.name, ${q}), similarity(g.name, ${q})) + case when (o.name || ' ' || g.name) ilike ${prefix} then 0.5 else 0 end as score
      from org_groups g join orgs o on o.id = g.org_id`);
  if (want("school"))
    parts.push(sql`select 'school' as kind, s.id, s.name as label, coalesce(s.state, '') as sub, '/schools/' || s.slug as href,
      similarity(s.name, ${q}) + case when s.name ilike ${prefix} then 0.5 else 0 end as score from schools s`);
  if (want("track"))
    parts.push(sql`select 'track' as kind, t.id, t.name as label, 'Plan B' as sub, '/plan-b/' || t.slug as href,
      similarity(t.name, ${q}) + case when t.name ilike ${prefix} then 0.5 else 0 end as score from tracks t`);
  if (want("role"))
    parts.push(sql`select 'role' as kind, r.id, r.name as label, 'How to become' as sub, '/how-to-become/' || r.slug as href,
      similarity(r.name, ${q}) + case when r.name ilike ${prefix} then 0.5 else 0 end as score from roles r where r.slug <> 'pending-review'`);
  if (parts.length === 0) return [];
  const union = sql.join(parts, sql` union all `);
  const result = await db.execute(sql`select * from (${union}) hits where score > 0.25 order by score desc, label asc limit ${limit}`);
  return rowsOf<SearchHit>(result).map((r) => ({ ...r, id: Number(r.id), score: Number(r.score) }));
}
