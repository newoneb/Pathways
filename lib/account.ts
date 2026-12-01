// Account page data for the signed-in user (their own data only).
import { count, eq } from "drizzle-orm";
import * as t from "../db/schema";
import type { Db } from "./db";

export async function hasProfile(db: Db, userId: string): Promise<boolean> {
  const [row] = await db.select({ n: count() }).from(t.profiles).where(eq(t.profiles.userId, userId));
  return Number(row?.n ?? 0) > 0;
}

export async function accountSummary(db: Db, userId: string) {
  const [user] = await db.select({ email: t.users.email, emailType: t.users.emailType, verifiedAt: t.users.verifiedAt, isAdmin: t.users.isAdmin }).from(t.users).where(eq(t.users.id, userId));
  if (!user) return null;
  const profiles = await db.select({ id: t.profiles.id, verifiedAt: t.profiles.verifiedAt, createdAt: t.profiles.createdAt }).from(t.profiles).where(eq(t.profiles.userId, userId));
  return { ...user, profiles };
}
