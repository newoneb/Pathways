// Loads the curated taxonomy (spec §15) and dev school fixtures. Idempotent: upserts by slug.
import { and, eq } from "drizzle-orm";
import * as t from "../db/schema";
import devSchools from "../db/seed/schools.dev.json";
import taxonomy from "../db/seed/taxonomy.json";
import type { Db } from "./db";
import { slugify } from "./slug";

type OrgRow = [string, string, string | null, string | null, string[], string?];
type RoleRow = [string, string, string | null, number, string?];

export async function seedTaxonomy(db: Db): Promise<{ orgs: number; groups: number; roles: number; tracks: number; cities: number }> {
  const templates = taxonomy.groupTemplates as Record<string, string[]>;
  let groups = 0;
  for (const [name, type, naics2, template, aliases, slug] of taxonomy.orgs as OrgRow[]) {
    const orgSlug = slug ?? slugify(name);
    await db.insert(t.orgs).values({ name, slug: orgSlug, type: type as never, naics2, aliases }).onConflictDoUpdate({ target: t.orgs.slug, set: { name, type: type as never, naics2, aliases } });
    if (!template) continue;
    const [org] = await db.select({ id: t.orgs.id }).from(t.orgs).where(eq(t.orgs.slug, orgSlug));
    for (const g of templates[template] ?? []) {
      const gSlug = slugify(g.replace(/&/g, "and"));
      const [exists] = await db.select({ id: t.orgGroups.id }).from(t.orgGroups).where(and(eq(t.orgGroups.orgId, org.id), eq(t.orgGroups.slug, gSlug)));
      if (!exists) {
        await db.insert(t.orgGroups).values({ orgId: org.id, name: g, slug: gSlug });
        groups++;
      }
    }
  }
  for (const [name, family, soc, seniority, slug] of taxonomy.roles as RoleRow[]) {
    const s = slug ?? slugify(name);
    await db.insert(t.roles).values({ name, slug: s, family, socCode: soc, seniorityLevel: seniority }).onConflictDoUpdate({ target: t.roles.slug, set: { name, family, socCode: soc, seniorityLevel: seniority } });
  }
  for (const [name, targetFamily] of taxonomy.tracks as [string, string][]) {
    await db.insert(t.tracks).values({ name, slug: slugify(name), targetFamily }).onConflictDoUpdate({ target: t.tracks.slug, set: { name, targetFamily } });
  }
  const existingCities = new Set((await db.select({ name: t.cities.name }).from(t.cities)).map((c) => c.name));
  for (const [name, cbsa] of taxonomy.cities as [string, string | null][]) {
    if (!existingCities.has(name)) await db.insert(t.cities).values({ name, cbsaCode: cbsa });
  }
  return { orgs: taxonomy.orgs.length, groups, roles: taxonomy.roles.length, tracks: taxonomy.tracks.length, cities: taxonomy.cities.length };
}

export async function seedDevSchools(db: Db): Promise<number> {
  for (const [name, state, tier] of devSchools.schools as [string, string, number][]) {
    await db.insert(t.schools).values({ name, slug: slugify(name), state, tierCluster: tier }).onConflictDoNothing();
  }
  return devSchools.schools.length;
}
