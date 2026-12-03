// D-051: sign-in links survive email security scanners, and a double press of the button isn't an error.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { completeEmailVerification, startEmailVerification, tokenAlreadyUsedBy } from "../../lib/auth";
import { magicLinkUrl, safeNext } from "../../lib/verify";
import { freshDb, type TestDb } from "../helpers/db";

const T0 = new Date("2026-12-01T12:00:00Z");
const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);

let t: TestDb;
beforeEach(async () => {
  t = await freshDb();
});
afterEach(async () => {
  await t.client.close();
});

describe("magicLinkUrl", () => {
  it("points at the button page, not the endpoint that uses the token", () => {
    expect(magicLinkUrl("https://x.app", "a_b-c")).toBe("https://x.app/verify?token=a_b-c");
    expect(magicLinkUrl("https://x.app", "tok", "/checkin")).toBe("https://x.app/verify?token=tok&next=%2Fcheckin");
  });
});

describe("safeNext", () => {
  it("only allows our own pages", () => {
    expect(safeNext("/checkin")).toBe("/checkin");
    expect(safeNext("https://evil.example")).toBe("/account?verified=1");
    expect(safeNext("//evil.example")).toBe("/account?verified=1");
    expect(safeNext(null)).toBe("/account?verified=1");
  });
});

describe("tokenAlreadyUsedBy", () => {
  it("is true only for the same user's used, unexpired token", async () => {
    const { userId, token } = await startEmailVerification(t.db, "eli@uchicago.edu", T0);
    const other = await startEmailVerification(t.db, "someone@uchicago.edu", T0);
    expect(await tokenAlreadyUsedBy(t.db, token, userId, at(1))).toBe(false); // not used yet
    expect(await completeEmailVerification(t.db, token, at(1))).toBe(userId);
    expect(await tokenAlreadyUsedBy(t.db, token, userId, at(2))).toBe(true); // second press
    expect(await tokenAlreadyUsedBy(t.db, token, other.userId, at(2))).toBe(false); // someone else
    expect(await tokenAlreadyUsedBy(t.db, token, userId, at(31))).toBe(false); // expired
    expect(await tokenAlreadyUsedBy(t.db, "no-such-token", userId, at(2))).toBe(false);
  });
});
