// Site-wide switches stored in the database, so an admin can flip them without a redeploy (D-074).
import { desc, eq, isNotNull } from "drizzle-orm";
import * as t from "../db/schema";
import type { Db } from "./db";
import { includeSynthetic } from "./env";

const TTL_MS = 15_000; // each server instance re-reads a switch at most every 15 seconds
const cache = new Map<string, { value: string | null; at: number }>();

export async function getSetting(db: Db, key: string): Promise<string | null> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const [row] = await db.select({ value: t.siteSettings.value }).from(t.siteSettings).where(eq(t.siteSettings.key, key));
  const value = row?.value ?? null;
  cache.set(key, { value, at: Date.now() });
  return value;
}

export async function setSetting(db: Db, key: string, value: string) {
  await db.insert(t.siteSettings).values({ key, value }).onConflictDoUpdate({ target: t.siteSettings.key, set: { value, updatedAt: new Date() } });
  cache.delete(key);
}

export const DEMO_MODE = "demo_mode";

/**
 * Whether made-up people count in the numbers. Always in development and tests (lib/env.ts
 * includeSynthetic); on the live site only while an admin has demo mode on.
 */
export async function showDemoData(db: Db): Promise<boolean> {
  if (includeSynthetic()) return true;
  return (await getSetting(db, DEMO_MODE)) === "on";
}

/**
 * Whether the numbers people see right now include made-up people: what the last finished recompute
 * used. The band follows this rather than the switch, so it never disappears while demo data is still in
 * the tables (or appears before it is). Read fresh every time (one indexed row): server code runs in more
 * than one module copy, so a cached answer could lag the tables after a switch.
 */
export async function demoInNumbers(db: Db): Promise<boolean> {
  const [row] = await db.select({ stats: t.recomputeRuns.stats }).from(t.recomputeRuns).where(isNotNull(t.recomputeRuns.finishedAt)).orderBy(desc(t.recomputeRuns.id)).limit(1);
  return Boolean(row?.stats?.demo);
}

/** Drops the cached answers after a switch or a recompute, in this server instance. */
export function forgetSettings() {
  cache.clear();
}
