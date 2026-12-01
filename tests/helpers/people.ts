// Builds controlled datasets for integration tests.
import { eq } from "drizzle-orm";
import * as t from "../../db/schema";
import type { Db } from "../../lib/db";

let counter = 0;

export type PersonSpec = {
  verified?: boolean; // default true (edu email, verified submission)
  synthetic?: boolean;
  school?: string; // school slug
  gpa?: string;
  gradYear?: number;
  positions: [role: string, org: string, startYear: number, group?: string][];
  attempt?: { track: string; outcome: string; nextIndex?: number };
};

const idBySlug = async (db: Db, table: typeof t.orgs | typeof t.roles | typeof t.tracks | typeof t.schools, slug: string) => {
  const [row] = await db.select({ id: table.id }).from(table).where(eq(table.slug, slug));
  if (!row) throw new Error(`unknown slug ${slug}`);
  return row.id;
};

export async function addPerson(db: Db, p: PersonSpec): Promise<{ userId: string; profileId: number }> {
  const n = ++counter;
  const verified = p.verified ?? true;
  const now = new Date("2026-06-01T00:00:00Z");
  const [user] = await db
    .insert(t.users)
    .values({ email: `person-${n}@test.example.edu`, emailType: "edu", verifiedAt: verified ? now : null })
    .returning({ id: t.users.id });
  const [profile] = await db
    .insert(t.profiles)
    .values({
      userId: user.id,
      schoolId: p.school ? await idBySlug(db, t.schools, p.school) : null,
      gradYear: p.gradYear ?? 2022,
      degreeLevel: "bachelors",
      majorCip2: "45",
      gpaBand: (p.gpa ?? "3.7-3.89") as never,
      isSynthetic: p.synthetic ?? false,
      verifiedAt: verified ? now : null,
    })
    .returning({ id: t.profiles.id });
  const ids: number[] = [];
  for (const [role, org, startYear, group] of p.positions) {
    const orgId = await idBySlug(db, t.orgs, org);
    let groupId: number | null = null;
    if (group) {
      const [g] = await db.select({ id: t.orgGroups.id, orgId: t.orgGroups.orgId, slug: t.orgGroups.slug }).from(t.orgGroups).where(eq(t.orgGroups.slug, group));
      groupId = g?.orgId === orgId ? g.id : null;
    }
    const [pos] = await db.insert(t.positions).values({ profileId: profile.id, orgId, orgGroupId: groupId, roleId: await idBySlug(db, t.roles, role), startYear }).returning({ id: t.positions.id });
    ids.push(pos.id);
  }
  if (p.attempt) {
    await db.insert(t.attempts).values({
      profileId: profile.id,
      trackId: await idBySlug(db, t.tracks, p.attempt.track),
      cycleYear: (p.gradYear ?? 2022) - 1,
      stageReached: "final_round",
      outcome: p.attempt.outcome as never,
      nextPositionId: p.attempt.nextIndex !== undefined ? ids[p.attempt.nextIndex] : null,
    });
  }
  return { userId: user.id, profileId: profile.id };
}

export async function addMany(db: Db, count: number, p: PersonSpec) {
  const out = [];
  for (let i = 0; i < count; i++) out.push(await addPerson(db, p));
  return out;
}
