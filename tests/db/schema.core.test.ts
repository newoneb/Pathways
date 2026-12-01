// Contract for T105: db/schema.ts part 1 (spec §13 + ARCHITECTURE.md §3). Workers must not edit this file.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { freshDb, type TestDb } from "../helpers/db";

let t: TestDb;
beforeEach(async () => {
  t = await freshDb();
});
afterEach(async () => {
  await t.client.close();
});

const q = async <T>(sql: string, params: unknown[] = []) => (await t.client.query<T>(sql, params)).rows;
const columns = async (table: string) =>
  (await q<{ column_name: string }>("select column_name from information_schema.columns where table_name = $1", [table])).map(
    (r) => r.column_name,
  );
const count = async (table: string) => Number((await q<{ c: number }>(`select count(*)::int as c from ${table}`))[0].c);

async function seedUserWithPath() {
  const [{ id: userId }] = await q<{ id: string }>("insert into users (email, email_type) values ('a@uchicago.edu', 'edu') returning id");
  const [{ id: profileId }] = await q<{ id: number }>(
    "insert into profiles (user_id, grad_year, degree_level, major_cip2, gpa_band) values ($1, 2027, 'bachelors', '45', '3.7-3.89') returning id",
    [userId],
  );
  const [{ id: orgId }] = await q<{ id: number }>("insert into orgs (name, slug, type) values ('Evercore', 'evercore', 'bank') returning id");
  const [{ id: roleId }] = await q<{ id: number }>(
    "insert into roles (name, slug, family) values ('Investment Banking Analyst', 'investment-banking-analyst', 'investment banking analyst') returning id",
  );
  const [{ id: trackId }] = await q<{ id: number }>(
    "insert into tracks (name, slug) values ('Investment Banking', 'investment-banking') returning id",
  );
  const [{ id: positionId }] = await q<{ id: number }>(
    "insert into positions (profile_id, org_id, role_id, start_year) values ($1, $2, $3, 2027) returning id",
    [profileId, orgId, roleId],
  );
  await q(
    "insert into attempts (profile_id, track_id, cycle_year, stage_reached, outcome, next_position_id) values ($1, $2, 2026, 'final_round', 'no_offer', $3)",
    [profileId, trackId, positionId],
  );
  await q("insert into email_tokens (user_id, token_hash, expires_at) values ($1, 'h', now())", [userId]);
  return { userId, profileId, trackId };
}

describe("schema part 1", () => {
  it("creates the taxonomy, user, submission and operations tables", async () => {
    const names = (await q<{ table_name: string }>("select table_name from information_schema.tables where table_schema = 'public'")).map(
      (r) => r.table_name,
    );
    for (const n of [
      "schools", "orgs", "org_groups", "roles", "cities", "tracks", "users", "email_tokens",
      "profiles", "positions", "attempts", "moderation_flags", "normalization_queue", "rate_limits",
    ]) {
      expect(names).toContain(n);
    }
  });

  it("gives users verification and age-attestation columns", async () => {
    expect(await columns("users")).toEqual(
      expect.arrayContaining([
        "id", "email", "email_type", "verified_at", "created_at", "is_admin",
        "attested_13_plus_at", "attested_adult_or_enrolled_at",
      ]),
    );
  });

  it("marks synthetic profiles and has no visibility column", async () => {
    const cols = await columns("profiles");
    expect(cols).toContain("is_synthetic");
    expect(cols).not.toContain("visibility");
    const { profileId } = await seedUserWithPath();
    const [p] = await q<{ is_synthetic: boolean }>("select is_synthetic from profiles where id = $1", [profileId]);
    expect(p.is_synthetic).toBe(false);
  });

  it("rejects values outside the enums", async () => {
    await expect(q("insert into orgs (name, type) values ('X', 'bakery')")).rejects.toThrow();
    await expect(q("insert into users (email, email_type) values ('x@y.com', 'school')")).rejects.toThrow();
  });

  it("allows one attempt per profile, track and cycle", async () => {
    const { profileId, trackId } = await seedUserWithPath();
    await expect(
      q("insert into attempts (profile_id, track_id, cycle_year, stage_reached, outcome) values ($1, $2, 2026, 'applied', 'withdrew')", [
        profileId,
        trackId,
      ]),
    ).rejects.toThrow();
  });

  it("deletes everything a user submitted when the user is deleted", async () => {
    const { userId } = await seedUserWithPath();
    await q("delete from users where id = $1", [userId]);
    for (const table of ["profiles", "positions", "attempts", "email_tokens"]) {
      expect(await count(table)).toBe(0);
    }
  });
});
