// D-073: the 6-digit code in the sign-in email signs in the browser that asked, once, and survives only a
// few wrong guesses. The link in the same email keeps working either way.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as t from "../../db/schema";
import { completeEmailCode, completeEmailVerification, startEmailVerification } from "../../lib/auth";
import { CODE_MAX_ATTEMPTS, cleanSignInCode } from "../../lib/verify";
import { freshDb, type TestDb } from "../helpers/db";

const T0 = new Date("2026-12-04T12:00:00Z");
const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);
const EMAIL = "student@uchicago.edu";
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");

let db: TestDb;
beforeEach(async () => {
  db = await freshDb();
});
afterEach(async () => {
  await db.client.close();
});

describe("sign-in codes (D-073)", () => {
  it("issues six digits with every link, and only a keyed hash of them is stored", async () => {
    const { code, token } = await startEmailVerification(db.db, EMAIL, T0);
    expect(code).toMatch(/^\d{6}$/);
    const [row] = await db.db.select().from(t.emailTokens);
    expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.codeHash).not.toContain(code);
    expect(row.tokenHash).not.toBe(token);
  });

  it("signs in once with the code, marks the email verified, and then the code is spent", async () => {
    const { code, userId } = await startEmailVerification(db.db, ` ${EMAIL.toUpperCase()} `, T0);
    expect(await completeEmailCode(db.db, EMAIL, code, at(5))).toEqual({ ok: true, userId });
    const [u] = await db.db.select({ verifiedAt: t.users.verifiedAt }).from(t.users).where(eq(t.users.id, userId));
    expect(u.verifiedAt).toEqual(at(5));
    expect(await completeEmailCode(db.db, EMAIL, code, at(6))).toEqual({ ok: false, reason: "none" });
  });

  it("uses up the link when the code signs in, and the code when the link does", async () => {
    const a = await startEmailVerification(db.db, EMAIL, T0);
    expect((await completeEmailCode(db.db, EMAIL, a.code, at(1))).ok).toBe(true);
    expect(await completeEmailVerification(db.db, a.token, at(2))).toBeNull();
    const b = await startEmailVerification(db.db, EMAIL, at(3));
    expect(await completeEmailVerification(db.db, b.token, at(4))).toBe(b.userId);
    expect(await completeEmailCode(db.db, EMAIL, b.code, at(5))).toEqual({ ok: false, reason: "none" });
  });

  it(`stops accepting a code after ${CODE_MAX_ATTEMPTS} wrong guesses, but the link still works`, async () => {
    const { code, token, userId } = await startEmailVerification(db.db, EMAIL, T0);
    for (let i = 0; i < CODE_MAX_ATTEMPTS; i++) expect(await completeEmailCode(db.db, EMAIL, wrong(code), at(1))).toEqual({ ok: false, reason: "wrong" });
    expect(await completeEmailCode(db.db, EMAIL, code, at(2))).toEqual({ ok: false, reason: "none" });
    expect(await completeEmailVerification(db.db, token, at(3))).toBe(userId);
  });

  it("refuses expired codes, and treats an unknown email like an expired code", async () => {
    const { code } = await startEmailVerification(db.db, EMAIL, T0);
    expect(await completeEmailCode(db.db, EMAIL, code, at(31))).toEqual({ ok: false, reason: "none" });
    expect(await completeEmailCode(db.db, "nobody@uchicago.edu", code, at(1))).toEqual({ ok: false, reason: "none" });
  });

  it("accepts the code from an earlier email while it's still live", async () => {
    const first = await startEmailVerification(db.db, EMAIL, T0);
    await startEmailVerification(db.db, EMAIL, at(2));
    expect((await completeEmailCode(db.db, EMAIL, first.code, at(3))).ok).toBe(true);
  });

  it("reads what people type: spaces and dashes are fine, anything else isn't a code", () => {
    expect(cleanSignInCode(" 123 456 ")).toBe("123456");
    expect(cleanSignInCode("123-456")).toBe("123456");
    expect(cleanSignInCode("12345")).toBeNull();
    expect(cleanSignInCode("12345a")).toBeNull();
    expect(cleanSignInCode(undefined)).toBeNull();
  });
});
