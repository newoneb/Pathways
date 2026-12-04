// Email verification building blocks (spec F1, D-009).
// Users prove an .edu or work address with a magic link. Only a SHA-256 hash of the link's
// token is stored, so a database leak can't be replayed. Sessions are HMAC-signed cookies.
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export type EmailType = "edu" | "work" | "personal";

export const FREE_EMAIL_DOMAINS: string[] = [
  "gmail.com", "googlemail.com", "yahoo.com", "outlook.com", "hotmail.com", "live.com", "msn.com",
  "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com", "gmx.com", "yandex.ru", "mail.ru",
];

export const TOKEN_TTL_MS = 30 * 60 * 1000; // magic links expire after 30 minutes
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // sessions last 30 days

// Where a sign-in link may send someone afterwards: same-site paths from this list only, so a link
// can't be turned into an open redirect.
export const SIGN_IN_DESTINATIONS = ["/checkin", "/tracker", "/wrapped", "/account/path", "/live", "/clubs/new"] as const;

export function safeNext(next: string | null | undefined): string {
  if (next && (SIGN_IN_DESTINATIONS as readonly string[]).includes(next)) return next;
  if (next && /^\/c\/[a-z0-9]{6,12}$/.test(next)) return next; // a club invite link (D-058)
  return "/account?verified=1";
}

/**
 * The link emailed to people (D-051). It opens a page with a button; only pressing the button uses
 * the token. Email security scanners (Gmail, Outlook Safe Links) open links in incoming mail, and a
 * link that signed in on open was used up by the scanner before the person ever clicked it.
 */
export function magicLinkUrl(base: string, token: string, next?: string): string {
  const q = new URLSearchParams({ token });
  if (next) q.set("next", next);
  return `${base}/verify?${q.toString()}`;
}

/** "edu" for university domains (.edu, .edu.xx, .ac.xx), "personal" for free providers, else "work". */
export function classifyEmail(email: string): EmailType {
  const normalized = email.trim().toLowerCase();
  const parts = normalized.split("@");
  if (parts.length !== 2 || !parts[0]) throw new Error("invalid email");
  const domain = parts[1];
  const labels = domain.split(".");
  if (labels.length < 2 || labels.some((label) => label === "")) throw new Error("invalid email");

  if (domain.endsWith(".edu") || /\.edu\.[a-z]{2}$/.test(domain) || /\.ac\.[a-z]{2}$/.test(domain)) return "edu";
  return FREE_EMAIL_DOMAINS.includes(domain) ? "personal" : "work";
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Wrong guesses a code survives (D-073); after that only the link in the email works. */
export const CODE_MAX_ATTEMPTS = 5;

/** The 6-digit code in the same email as the link (D-073), uniformly random. */
export function createSignInCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/** Only an HMAC of the code is stored, keyed by the session secret and bound to its own token. */
export function hashSignInCode(code: string, tokenHash: string, secret: string): string {
  return createHmac("sha256", secret).update(`code.${tokenHash}.${code}`).digest("hex");
}

/** The six digits someone typed, ignoring spaces and dashes; null for anything else. */
export function cleanSignInCode(raw: unknown): string | null {
  const v = String(raw ?? "").replace(/[\s-]/g, "");
  return /^\d{6}$/.test(v) ? v : null;
}

/** 32 random bytes (256 bits) as base64url: 43 characters, no padding. */
export function createVerificationToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

/** Session cookie value: `${userId}.${expiresAtMs}.${HMAC(userId.expiresAtMs)}`. */
export function signSession(userId: string, secret: string, nowMs: number): string {
  const payload = `${userId}.${nowMs + SESSION_TTL_MS}`;
  return `${payload}.${sign(payload, secret)}`;
}

/** Returns the userId for a valid, unexpired session; null for anything else. Never throws. */
export function readSession(value: string, secret: string, nowMs: number): string | null {
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [userId, expiresAt, signature] = parts;
  const expected = Buffer.from(sign(`${userId}.${expiresAt}`, secret));
  const given = Buffer.from(signature);
  // Constant-time comparison so the signature can't be guessed byte by byte from response timing.
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const expiresAtMs = Number(expiresAt);
  if (!Number.isFinite(expiresAtMs) || nowMs > expiresAtMs) return null;
  return userId;
}

/** Spec F1: verified .edu/work submissions count fully; everything else is weighted 0.25. */
export function verificationWeight(user: { verifiedAt: Date | null; emailType: EmailType }): number {
  return user.verifiedAt && (user.emailType === "edu" || user.emailType === "work") ? 1 : 0.25;
}
