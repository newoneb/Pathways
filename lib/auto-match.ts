// Automatic matching (D-055): new employers are added to the directory instead of waiting for review, and
// job titles are matched by rule. Auto-added employers are marked source = "auto" and kept out of public
// search, so a typed name never shows up for other visitors; the people behind them still count in totals
// (which always need five or more people).
import { and, eq, inArray } from "drizzle-orm";
import * as t from "../db/schema";
import type { Db } from "./db";
import type { LlmSuggest } from "./llm";
import { AUTO_ACCEPT, normalizeName } from "./normalize";
import { roleFromOccupation } from "./occupations";
import { orgTypeFromName, roleFromTitle } from "./roles";
import { slugify } from "./slug";
import { ORG_TYPES } from "./taxonomy";

/** A name worth adding: has letters, isn't absurdly long, isn't a placeholder. */
export function addableOrgName(raw: string): boolean {
  const n = raw.trim();
  return n.length >= 2 && n.length <= 120 && /[a-z]/i.test(n) && !/^(n\/?a|none|unknown|confidential|test|asdf+)$/i.test(n);
}

/** Finds or adds an employer. Returns null for names that shouldn't be added. */
export async function findOrAddOrg(db: Db, raw: string, type: string | null): Promise<number | null> {
  const name = raw.trim().replace(/\s+/g, " ");
  if (!addableOrgName(name)) return null;
  const slug = slugify(name) || null;
  if (!slug) return null;
  const [existing] = await db.select({ id: t.orgs.id }).from(t.orgs).where(eq(t.orgs.slug, slug));
  if (existing) return existing.id;
  const kind = type && (ORG_TYPES as readonly string[]).includes(type) ? type : orgTypeFromName(name);
  await db.insert(t.orgs).values({ name, slug, type: kind as never, source: "auto" }).onConflictDoNothing();
  const [row] = await db.select({ id: t.orgs.id }).from(t.orgs).where(eq(t.orgs.slug, slug));
  return row?.id ?? null;
}

/**
 * Employers added automatically before D-066 could only be "company" or "other". Gives them the kind their
 * name now suggests ("Acme Realty" → real estate firm). Only automatic entries with those two kinds are
 * touched, so anything an admin set stays as set. Idempotent.
 */
export async function retypeAutoOrgs(db: Db): Promise<number> {
  const rows = await db.select({ id: t.orgs.id, name: t.orgs.name, type: t.orgs.type }).from(t.orgs).where(and(eq(t.orgs.source, "auto"), inArray(t.orgs.type, ["corp", "other"])));
  let changed = 0;
  for (const o of rows) {
    const guess = orgTypeFromName(o.name);
    if (guess !== o.type && guess !== "corp" && guess !== "other") {
      await db.update(t.orgs).set({ type: guess as never }).where(eq(t.orgs.id, o.id));
      changed++;
    }
  }
  return changed;
}

const GENERIC_ROLES = new Set(["analyst", "associate", "vice-president", "director", "managing-director", "partner", "other"]);

export async function orgTypeOf(db: Db, orgId: number | null): Promise<string | null> {
  if (!orgId) return null;
  const [o] = await db.select({ type: t.orgs.type, slug: t.orgs.slug }).from(t.orgs).where(eq(t.orgs.id, orgId));
  return o && o.slug !== "pending-review" ? o.type : null;
}

async function roleIdBySlug(db: Db, slug: string): Promise<number | null> {
  const [r] = await db.select({ id: t.roles.id }).from(t.roles).where(eq(t.roles.slug, slug));
  return r?.id ?? null;
}

/**
 * A typed title → role id, or null to send it for review. An exact match to a specific role wins; then the
 * rules (which read generic titles like "Associate" in light of the employer); then a close directory match.
 */
export async function matchRole(db: Db, title: string, orgType: string | null, llm?: LlmSuggest | null) {
  const r = await normalizeName(db, "role", title, { llm });
  if (r.id && r.source === "exact") {
    const [role] = await db.select({ slug: t.roles.slug }).from(t.roles).where(eq(t.roles.id, r.id));
    if (role && !GENERIC_ROLES.has(role.slug)) return { id: r.id, candidates: r.candidates };
  }
  const ruled = roleFromTitle(title, orgType);
  const ruledId = ruled ? await roleIdBySlug(db, ruled) : null;
  if (ruledId) return { id: ruledId, candidates: r.candidates };
  if (r.id && r.confidence >= AUTO_ACCEPT) return { id: r.id, candidates: r.candidates };
  // Last, the U.S. Department of Labor's list of job titles (D-067), when it has been loaded.
  const occupational = await roleFromOccupation(db, title).catch(() => null);
  if (occupational) return { id: occupational, candidates: r.candidates };
  return { id: null, candidates: r.candidates };
}

/**
 * Clears the review queue with the same rules new submissions now get: employers are matched or added,
 * titles matched by rule. Whatever still has no answer stays for a person.
 */
export async function autoResolveQueue(db: Db): Promise<{ orgs: number; roles: number; left: number }> {
  const pending = await db.select().from(t.normalizationQueue).where(eq(t.normalizationQueue.status, "pending"));
  let orgs = 0;
  let roles = 0;
  for (const item of pending.filter((q) => q.kind === "org")) {
    if (!item.positionId) continue;
    const r = await normalizeName(db, "org", item.rawText);
    const id = r.id && r.confidence >= AUTO_ACCEPT ? r.id : await findOrAddOrg(db, item.rawText, null);
    if (!id) continue;
    await db.update(t.positions).set({ orgId: id, orgGroupId: null }).where(eq(t.positions.id, item.positionId));
    await db.update(t.normalizationQueue).set({ status: "auto", suggestionId: id }).where(eq(t.normalizationQueue.id, item.id));
    orgs++;
  }
  const roleItems = pending.filter((q) => q.kind === "role" && q.positionId);
  const positions = roleItems.length
    ? await db.select({ id: t.positions.id, orgId: t.positions.orgId }).from(t.positions).where(inArray(t.positions.id, roleItems.map((q) => q.positionId!)))
    : [];
  for (const item of roleItems) {
    const pos = positions.find((p) => p.id === item.positionId);
    if (!pos) continue;
    const m = await matchRole(db, item.rawText, await orgTypeOf(db, pos.orgId));
    if (!m.id) continue;
    await db.update(t.positions).set({ roleId: m.id }).where(eq(t.positions.id, pos.id));
    await db.update(t.normalizationQueue).set({ status: "auto", suggestionId: m.id }).where(and(eq(t.normalizationQueue.id, item.id), eq(t.normalizationQueue.status, "pending")));
    roles++;
  }
  const left = (await db.select({ id: t.normalizationQueue.id }).from(t.normalizationQueue).where(eq(t.normalizationQueue.status, "pending"))).length;
  return { orgs, roles, left };
}
