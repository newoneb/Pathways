// Contract for T107: email-verification flow on a real Postgres (spec F1, §14.6, D-009).
// Workers must not edit this file.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { completeEmailVerification, deleteAccount, startEmailVerification } from "../../lib/auth";
import { hashToken } from "../../lib/verify";
import { freshDb, type TestDb } from "../helpers/db";

const T0 = new Date("2026-12-01T12:00:00Z");
const MIN = 60_000;
const at = (minutes: number) => new Date(T0.getTime() + minutes * MIN);

let t: TestDb;
beforeEach(async () => {
  t = await freshDb();
});
afterEach(async () => {
  await t.client.close();
});
const q = async <T>(sql: string, params: unknown[] = []) => (await t.client.query<T>(sql, params)).rows;

describe("startEmailVerification", () => {
  it("creates a normalized user and stores only a hash of the token", async () => {
    const { userId, token } = await startEmailVerification(t.db, "  Eli@UChicago.edu ", T0);
    const [user] = await q<{ email: string; email_type: string; verified_at: Date | null }>(
      "select email, email_type, verified_at from users where id = $1",
      [userId],
    );
    expect(user).toEqual({ email: "eli@uchicago.edu", email_type: "edu", verified_at: null });
    const tokens = await q<{ token_hash: string; expires_at: Date }>("select token_hash, expires_at from email_tokens where user_id = $1", [userId]);
    expect(tokens).toHaveLength(1);
    expect(tokens[0].token_hash).toBe(hashToken(token));
    expect(new Date(tokens[0].expires_at).getTime()).toBe(at(30).getTime());
  });

  it("reuses the existing user for the same email", async () => {
    const a = await startEmailVerification(t.db, "eli@uchicago.edu", T0);
    const b = await startEmailVerification(t.db, "ELI@uchicago.edu", at(1));
    expect(b.userId).toBe(a.userId);
    expect((await q("select id from users")).length).toBe(1);
    expect((await q("select id from email_tokens")).length).toBe(2);
  });

  it("throws on an invalid email", async () => {
    await expect(startEmailVerification(t.db, "not-an-email", T0)).rejects.toThrow();
  });
});

describe("completeEmailVerification", () => {
  it("verifies once with a valid token", async () => {
    const { userId, token } = await startEmailVerification(t.db, "eli@uchicago.edu", T0);
    expect(await completeEmailVerification(t.db, token, at(5))).toBe(userId);
    const [user] = await q<{ verified_at: Date }>("select verified_at from users where id = $1", [userId]);
    expect(new Date(user.verified_at).getTime()).toBe(at(5).getTime());
    expect(await completeEmailVerification(t.db, token, at(6))).toBeNull();
  });

  it("rejects an expired token", async () => {
    const { userId, token } = await startEmailVerification(t.db, "eli@uchicago.edu", T0);
    expect(await completeEmailVerification(t.db, token, at(31))).toBeNull();
    const [user] = await q<{ verified_at: Date | null }>("select verified_at from users where id = $1", [userId]);
    expect(user.verified_at).toBeNull();
  });

  it("rejects an unknown token", async () => {
    expect(await completeEmailVerification(t.db, "no-such-token", T0)).toBeNull();
  });
});

describe("deleteAccount (spec §14.6)", () => {
  it("removes the user and everything they submitted", async () => {
    const { userId } = await startEmailVerification(t.db, "eli@uchicago.edu", T0);
    await q("insert into profiles (user_id, grad_year, degree_level, major_cip2, gpa_band) values ($1, 2027, 'bachelors', '45', '3.7-3.89')", [userId]);
    expect(await deleteAccount(t.db, userId)).toBe(true);
    expect((await q("select id from users")).length).toBe(0);
    expect((await q("select id from profiles")).length).toBe(0);
    expect((await q("select id from email_tokens")).length).toBe(0);
    expect(await deleteAccount(t.db, userId)).toBe(false);
  });
});
