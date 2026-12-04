// Database steps of magic-link verification (spec F1) and one-click deletion (spec §14.6).
// Sending the email and the HTTP routes come in Phase 3 (D-012).
import { and, eq, gt, inArray, isNotNull, isNull, lt, ne, sql } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { emailTokens, profiles, users } from "../db/schema";
import { timingSafeEqual } from "node:crypto";
import { sessionSecret } from "./env";
import { CODE_MAX_ATTEMPTS, TOKEN_TTL_MS, classifyEmail, createSignInCode, createVerificationToken, hashSignInCode, hashToken } from "./verify";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = PgDatabase<any, any, any>;

/** Creates (or reuses) the user for this email and issues a one-time token and its 6-digit code (D-073). Throws on an invalid email. */
export async function startEmailVerification(
  db: Db,
  email: string,
  now: Date,
  opts: { profileId?: number } = {},
): Promise<{ userId: string; token: string; code: string }> {
  const emailType = classifyEmail(email); // validates before anything is written
  const [user] = await db
    .insert(users)
    .values({ email: email.trim().toLowerCase(), emailType })
    .onConflictDoUpdate({ target: users.email, set: { emailType } })
    .returning({ id: users.id });

  const { token, tokenHash } = createVerificationToken();
  const code = createSignInCode();
  await db.insert(emailTokens).values({
    userId: user.id, tokenHash, codeHash: hashSignInCode(code, tokenHash, sessionSecret()), profileId: opts.profileId ?? null, expiresAt: new Date(now.getTime() + TOKEN_TTL_MS),
  });
  return { userId: user.id, token, code };
}

/** Consumes a valid token (single use, unexpired) and marks the user verified. Returns the userId or null. */
export async function completeEmailVerification(db: Db, token: string, now: Date): Promise<string | null> {
  // One conditional UPDATE, so two concurrent clicks can't both consume the same token.
  const [consumed] = await db
    .update(emailTokens)
    .set({ usedAt: now })
    .where(and(eq(emailTokens.tokenHash, hashToken(token)), isNull(emailTokens.usedAt), gt(emailTokens.expiresAt, now)))
    .returning({ userId: emailTokens.userId, profileId: emailTokens.profileId });
  if (!consumed) return null;
  return finishVerification(db, consumed, now);
}

/** After a token is used, by its link or its code: the user is verified, and so is the submission it was for. */
async function finishVerification(db: Db, consumed: { userId: string; profileId: number | null }, now: Date): Promise<string> {
  // Keep the first verification time if the user verifies again.
  await db.update(users).set({ verifiedAt: sql`coalesce(${users.verifiedAt}, ${now})` }).where(eq(users.id, consumed.userId));

  // D-014: verification is per submission. The verified submission becomes the user's one path;
  // any other submission under this email (older versions, or someone else's typed under it) goes.
  if (consumed.profileId) {
    await db.update(profiles).set({ verifiedAt: now }).where(eq(profiles.id, consumed.profileId));
    await db.delete(profiles).where(and(eq(profiles.userId, consumed.userId), ne(profiles.id, consumed.profileId)));
  }
  return consumed.userId;
}

export type CodeResult = { ok: true; userId: string } | { ok: false; reason: "wrong" | "none" };

/**
 * Signs in with the 6-digit code from the email (D-073), for when the link would open in another browser.
 * Any of the person's unused, unexpired codes works. A wrong guess counts against all of them, and a code
 * dies after CODE_MAX_ATTEMPTS wrong guesses (the link in the same email still works). An unknown email
 * looks the same as an expired code.
 */
export async function completeEmailCode(db: Db, email: string, code: string, now: Date): Promise<CodeResult> {
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email.trim().toLowerCase()));
  if (!user) return { ok: false, reason: "none" };
  const live = and(eq(emailTokens.userId, user.id), isNull(emailTokens.usedAt), gt(emailTokens.expiresAt, now), isNotNull(emailTokens.codeHash), lt(emailTokens.codeAttempts, CODE_MAX_ATTEMPTS));
  const rows = await db.select({ id: emailTokens.id, tokenHash: emailTokens.tokenHash, codeHash: emailTokens.codeHash }).from(emailTokens).where(live);
  if (!rows.length) return { ok: false, reason: "none" };
  const secret = sessionSecret();
  const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const match = rows.find((r) => same(r.codeHash ?? "", hashSignInCode(code, r.tokenHash, secret)));
  if (!match) {
    await db.update(emailTokens).set({ codeAttempts: sql`${emailTokens.codeAttempts} + 1` }).where(inArray(emailTokens.id, rows.map((r) => r.id)));
    return { ok: false, reason: "wrong" };
  }
  // The same single-use guarantee as the link: one conditional UPDATE.
  const [consumed] = await db
    .update(emailTokens)
    .set({ usedAt: now })
    .where(and(eq(emailTokens.id, match.id), live))
    .returning({ userId: emailTokens.userId, profileId: emailTokens.profileId });
  if (!consumed) return { ok: false, reason: "none" };
  return { ok: true, userId: await finishVerification(db, consumed, now) };
}

/**
 * True when this token was already used by this same user and hasn't expired: a double press of the
 * sign-in button, or the browser resending the form. The person is already signed in, so the page
 * shouldn't tell them the link expired.
 */
export async function tokenAlreadyUsedBy(db: Db, token: string, userId: string, now: Date): Promise<boolean> {
  const [row] = await db
    .select({ id: emailTokens.id, usedAt: emailTokens.usedAt })
    .from(emailTokens)
    .where(and(eq(emailTokens.tokenHash, hashToken(token)), eq(emailTokens.userId, userId), gt(emailTokens.expiresAt, now)));
  return Boolean(row?.usedAt);
}

/** Deletes the user; foreign-key cascades remove profiles, positions, attempts and tokens. Callers then recompute (§14.6). */
export async function deleteAccount(db: Db, userId: string): Promise<boolean> {
  const deleted = await db.delete(users).where(eq(users.id, userId)).returning({ id: users.id });
  return deleted.length > 0;
}
