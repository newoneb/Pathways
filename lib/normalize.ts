// Name normalization (spec §15): map a typed firm, group or title onto the taxonomy.
// 1) exact name / alias / slug match  2) trigram candidates  3) optional LLM pick among candidates.
// Confidence < 0.8: employers are added automatically and titles matched by rule (D-055, lib/auto-match.ts);
// only what still has no answer goes to the admin review queue.
import { and, eq, sql } from "drizzle-orm";
import * as t from "../db/schema";
import type { Db } from "./db";
import { rowsOf } from "./db";
import type { LlmSuggest } from "./llm";
import { orgKey } from "./roles";
import { slugify } from "./slug";

export const AUTO_ACCEPT = 0.8;
export type Kind = "org" | "group" | "role";
export type NormalizeResult = { id: number | null; confidence: number; source: "exact" | "trigram" | "llm" | "none"; candidates: { id: number; label: string; score: number }[] };

async function candidatesFor(db: Db, kind: Kind, raw: string, orgId?: number) {
  const q = raw.trim();
  const result =
    kind === "org"
      ? await db.execute(sql`select id, name as label,
            least(1, greatest(similarity(name, ${q}), coalesce((select max(similarity(a, ${q})) from unnest(aliases) a), 0)) + case when source = 'curated' then 0.05 else 0 end) as score
          from orgs where slug <> 'pending-review' and (source = 'curated' or name % ${q}) order by score desc, (source = 'curated') desc limit 6`)
      : kind === "role"
        ? await db.execute(sql`select id, name as label, similarity(name, ${q}) as score from roles where slug <> 'pending-review' order by score desc limit 6`)
        : await db.execute(sql`select id, name as label, similarity(name, ${q}) as score from org_groups where org_id = ${orgId ?? -1} order by score desc limit 6`);
  return rowsOf<{ id: number; label: string; score: number }>(result).map((r) => ({ id: Number(r.id), label: r.label, score: Number(r.score) }));
}

export async function normalizeName(db: Db, kind: Kind, raw: string, opts: { orgId?: number; llm?: LlmSuggest | null } = {}): Promise<NormalizeResult> {
  const name = raw.trim();
  const lower = name.toLowerCase();
  const slug = slugify(name);
  if (!name) return { id: null, confidence: 0, source: "none", candidates: [] };

  // 1) Exact matches are certain.
  if (kind === "org") {
    const [hit] = await db
      .select({ id: t.orgs.id })
      .from(t.orgs)
      .where(sql`lower(${t.orgs.name}) = ${lower} or ${t.orgs.slug} = ${slug} or exists (select 1 from unnest(${t.orgs.aliases}) a where lower(a) = ${lower})`);
    if (hit) return { id: hit.id, confidence: 1, source: "exact", candidates: [] };
  } else if (kind === "role") {
    const [hit] = await db.select({ id: t.roles.id }).from(t.roles).where(sql`lower(${t.roles.name}) = ${lower} or ${t.roles.slug} = ${slug}`);
    if (hit) return { id: hit.id, confidence: 1, source: "exact", candidates: [] };
  } else {
    const [hit] = await db
      .select({ id: t.orgGroups.id })
      .from(t.orgGroups)
      .where(and(eq(t.orgGroups.orgId, opts.orgId ?? -1), sql`(lower(${t.orgGroups.name}) = ${lower} or ${t.orgGroups.slug} = ${slug})`));
    if (hit) return { id: hit.id, confidence: 1, source: "exact", candidates: [] };
  }

  // 2) Trigram candidates.
  const candidates = await candidatesFor(db, kind, name, opts.orgId);
  if (candidates.length === 0) return { id: null, confidence: 0, source: "none", candidates };
  // "Cowen Inc." is Cowen and "Evercore Partners" is Evercore: the same name without legal suffixes is exact.
  if (kind === "org") {
    const key = orgKey(name);
    const same = key ? candidates.find((c) => orgKey(c.label) === key) : undefined;
    if (same) return { id: same.id, confidence: 0.95, source: "exact", candidates };
  }

  // 3) Ask the LLM to pick among real candidates only; otherwise trust a very close trigram match.
  if (opts.llm) {
    try {
      const pick = await opts.llm({ kind, raw: name, candidates: candidates.map(({ id, label }) => ({ id, label })) });
      if (pick.id !== null && candidates.some((c) => c.id === pick.id)) return { id: pick.id, confidence: pick.confidence, source: "llm", candidates };
    } catch {
      // LLM unavailable: fall through to trigram confidence.
    }
  }
  const best = candidates[0];
  return { id: best.id, confidence: Math.min(1, best.score), source: "trigram", candidates };
}
