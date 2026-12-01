// Cookies. Two kinds, both HMAC-signed with SESSION_SECRET:
//  - exits_session: a verified user's id (set only after the magic link is clicked).
//  - exits_unlock: give-to-get access to full views for 30 days (F1). Carries no identity.
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { e2eMode, isProduction, sessionSecret } from "./env";
import { SESSION_TTL_MS, readSession, signSession } from "./verify";

export const SESSION_COOKIE = "exits_session";
export const UNLOCK_COOKIE = "exits_unlock";
export const UNLOCK_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const sign = (payload: string) => createHmac("sha256", sessionSecret()).update(payload).digest("base64url");

export function signUnlock(nowMs: number): string {
  const payload = `unlock.${nowMs + UNLOCK_TTL_MS}`;
  return `${payload}.${sign(payload)}`;
}

export function readUnlock(value: string | undefined, nowMs: number): boolean {
  if (!value) return false;
  const parts = value.split(".");
  if (parts.length !== 3 || parts[0] !== "unlock") return false;
  const expected = Buffer.from(sign(`${parts[0]}.${parts[1]}`));
  const given = Buffer.from(parts[2]);
  return expected.length === given.length && timingSafeEqual(expected, given) && nowMs <= Number(parts[1]);
}

const cookieOpts = (maxAgeMs: number) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: isProduction() && !e2eMode(),
  path: "/",
  maxAge: Math.floor(maxAgeMs / 1000),
});

export async function setSessionCookie(userId: string) {
  (await cookies()).set(SESSION_COOKIE, signSession(userId, sessionSecret(), Date.now()), cookieOpts(SESSION_TTL_MS));
}

export async function setUnlockCookie() {
  (await cookies()).set(UNLOCK_COOKIE, signUnlock(Date.now()), cookieOpts(UNLOCK_TTL_MS));
}

export async function clearCookies() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(UNLOCK_COOKIE);
}

export async function currentUserId(): Promise<string | null> {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  return value ? readSession(value, sessionSecret(), Date.now()) : null;
}

/** Full (give-to-get) views: an unlock cookie from a recent submission. */
export async function hasFullAccess(): Promise<boolean> {
  return readUnlock((await cookies()).get(UNLOCK_COOKIE)?.value, Date.now());
}
