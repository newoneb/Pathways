id: T104
title: email classification, verification tokens and signed sessions
files: lib/verify.ts
read: tests/lib/verify.test.ts
test: node_modules/.bin/vitest run tests/lib/verify.test.ts
---
# T104: create lib/verify.ts

Building blocks for email verification (spec F1). Users prove an .edu or work address with a magic link. Only a hash of the link's token is stored, and sessions are HMAC-signed cookies.

## Exports
```ts
export type EmailType = "edu" | "work" | "personal";
export const FREE_EMAIL_DOMAINS: string[];
export const TOKEN_TTL_MS = 30 * 60 * 1000;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export function classifyEmail(email: string): EmailType
export function hashToken(token: string): string
export function createVerificationToken(): { token: string; tokenHash: string }
export function signSession(userId: string, secret: string, nowMs: number): string
export function readSession(value: string, secret: string, nowMs: number): string | null
export function verificationWeight(user: { verifiedAt: Date | null; emailType: EmailType }): number
```

## Rules
- `classifyEmail`: trim and lowercase first. An email is valid when it has exactly one "@", a non-empty part before it, and a domain that contains "." with no empty labels. Otherwise throw `new Error("invalid email")`.
  - Return "edu" if the domain ends with ".edu", or matches `/\.edu\.[a-z]{2}$/` or `/\.ac\.[a-z]{2}$/`.
  - Otherwise return "personal" if the domain is in `FREE_EMAIL_DOMAINS`, else "work".
- `FREE_EMAIL_DOMAINS`: gmail.com, googlemail.com, yahoo.com, outlook.com, hotmail.com, live.com, msn.com, icloud.com, me.com, aol.com, proton.me, protonmail.com, gmx.com, yandex.ru, mail.ru.
- `hashToken`: the SHA-256 hex digest of the token.
- `createVerificationToken`: 32 random bytes encoded as base64url (43 characters, no padding), plus that token's `hashToken`.
- `signSession`: returns `${userId}.${expiresAtMs}.${sig}`, where expiresAtMs = nowMs + SESSION_TTL_MS and sig = HMAC-SHA256 with `secret` over `${userId}.${expiresAtMs}`, encoded as base64url.
- `readSession`: return the userId only when all of these hold; otherwise return null and never throw.
  - The value splits on "." into exactly 3 parts.
  - The signature matches. Compare with `crypto.timingSafeEqual`, and only when both buffers have equal length.
  - nowMs <= expiresAtMs.
- `verificationWeight`: 1 if verifiedAt is set and emailType is "edu" or "work". Otherwise 0.25.

## Constraints
Only import from `node:crypto`. Named exports only.
