id: T107
title: email verification flow and account deletion
files: lib/auth.ts
read: tests/integration/auth.test.ts lib/verify.ts db/schema.ts tests/helpers/db.ts
test: node_modules/.bin/vitest run tests/integration/auth.test.ts tests/lib/verify.test.ts
---
# T107: create lib/auth.ts

These are the database steps of magic-link email verification (spec F1) and one-click account deletion (spec §14.6). Sending the email and the HTTP routes come in Phase 3. Use Drizzle query builders on the `users` and `emailTokens` tables from `db/schema.ts`, and helpers from `lib/verify.ts`.

## Exports
```ts
import type { PgDatabase } from "drizzle-orm/pg-core";
type Db = PgDatabase<any, any, any>;

export async function startEmailVerification(db: Db, email: string, now: Date): Promise<{ userId: string; token: string }>
export async function completeEmailVerification(db: Db, token: string, now: Date): Promise<string | null>
export async function deleteAccount(db: Db, userId: string): Promise<boolean>
```

## Rules
- `startEmailVerification`:
  1. Compute `classifyEmail(email)` first. It throws on an invalid email; let that error propagate.
  2. Store the email trimmed and lowercased. Insert the user, or reuse the existing row with that email via `onConflictDoUpdate` on `users.email`, setting `emailType`. Get the id with `.returning()`.
  3. Create a token with `createVerificationToken()`. Insert into `emailTokens` the userId, `tokenHash`, and `expiresAt` = now + TOKEN_TTL_MS. Never store the raw token.
  4. Return `{ userId, token }`.
- `completeEmailVerification`:
  1. In one update, set `usedAt = now` on the `emailTokens` row where `tokenHash = hashToken(token)`, `usedAt` is null and `expiresAt > now`. Return its userId.
  2. If no row was updated, return null.
  3. Otherwise set `users.verifiedAt` to `coalesce(verified_at, now)`, so an earlier verification time is kept. Use the drizzle `sql` template for this.
  4. Return the userId.
- `deleteAccount`: delete the user by id. The foreign-key cascades remove their profiles, positions, attempts and tokens. Return true if a row was deleted, else false.

## Constraints
Imports allowed: "drizzle-orm" (and, eq, gt, isNull, sql), "drizzle-orm/pg-core" (types), "../db/schema", "./verify".
