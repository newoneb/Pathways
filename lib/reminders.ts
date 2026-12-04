// Opt-in yearly reminders (brief §9): "how is it going?" with a one-click sign-in link to the check-in.
// Only for people who ticked the box, never more than once a year, capped per run to respect Gmail's limit.
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import * as t from "../db/schema";
import { startEmailVerification } from "./auth";
import type { Db } from "./db";
import { emailConfigured, sendEmail } from "./email";
import { sessionSecret, siteUrl } from "./env";
import { PLACEHOLDER_DOMAIN } from "./submit";
import { magicLinkUrl } from "./verify";

export const REMINDER_INTERVAL_DAYS = 365;
export const MAX_PER_RUN = 100;

const sign = (userId: string) => createHmac("sha256", sessionSecret()).update(`stop:${userId}`).digest("hex").slice(0, 32);
export const stopLink = (userId: string) => `${siteUrl()}/api/reminders/stop?u=${userId}&s=${sign(userId)}`;
export function verifyStop(userId: string, sig: string): boolean {
  const a = Buffer.from(sign(userId));
  const b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** People due a reminder: opted in, real email, joined over a year ago, not reminded in the last year. */
export async function dueForReminder(db: Db, now = new Date(), limit = MAX_PER_RUN) {
  const cutoff = new Date(now.getTime() - REMINDER_INTERVAL_DAYS * 86_400_000);
  return db
    .select({ id: t.users.id, email: t.users.email })
    .from(t.users)
    .where(and(eq(t.users.remindersOptIn, true), lt(t.users.createdAt, cutoff), or(isNull(t.users.lastRemindedAt), lt(t.users.lastRemindedAt, cutoff)), sql`${t.users.email} not like ${"%@" + PLACEHOLDER_DOMAIN}`))
    .limit(limit);
}

export async function sendReminders(db: Db, now = new Date()): Promise<{ due: number; sent: number }> {
  if (!emailConfigured()) return { due: 0, sent: 0 };
  const due = await dueForReminder(db, now);
  let sent = 0;
  for (const u of due) {
    const { token } = await startEmailVerification(db, u.email, now);
    const link = magicLinkUrl(siteUrl(), token, "/checkin");
    const ok = await sendEmail({
      to: u.email,
      subject: "A year on: how is it going?",
      text: `A year ago you asked Aheadways to check in. Two minutes: would you choose your path again, and has anything changed (a new job, a new offer)?\n\n${link}\n\nThat link signs you in and opens your check-in. It works for 30 minutes; after that, sign in at ${siteUrl()}/login.\n\nYour answers only ever count in totals of five or more people.\n\nStop these reminders: ${stopLink(u.id)}`,
    });
    if (ok) {
      sent++;
      await db.update(t.users).set({ lastRemindedAt: now }).where(eq(t.users.id, u.id));
    }
  }
  return { due: due.length, sent };
}
