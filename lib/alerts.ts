// Firm alerts (D-057): "email me about this firm". A daily digest tells each person which of their firms
// opened since the last email and which close within three days. One link stops all alerts.
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import * as t from "../db/schema";
import type { Db } from "./db";
import { emailConfigured, sendEmail } from "./email";
import { sessionSecret, siteUrl } from "./env";
import { PLACEHOLDER_DOMAIN } from "./submit";

export const CLOSING_SOON_DAYS = 3;
export const MAX_EMAILS_PER_RUN = 300; // stays well under Gmail's daily sending limit

export async function addAlert(db: Db, userId: string, orgId: number) {
  await db.insert(t.alerts).values({ userId, orgId }).onConflictDoNothing();
}
export async function removeAlert(db: Db, userId: string, orgId: number) {
  await db.delete(t.alerts).where(and(eq(t.alerts.userId, userId), eq(t.alerts.orgId, orgId)));
}
export async function alertsOf(db: Db, userId: string) {
  return db.select({ orgId: t.alerts.orgId, org: t.orgs.name, slug: t.orgs.slug }).from(t.alerts).innerJoin(t.orgs, eq(t.orgs.id, t.alerts.orgId)).where(eq(t.alerts.userId, userId)).orderBy(t.orgs.name);
}
export async function alertOrgIds(db: Db, userId: string | null): Promise<Set<number>> {
  if (!userId) return new Set();
  return new Set((await db.select({ orgId: t.alerts.orgId }).from(t.alerts).where(eq(t.alerts.userId, userId))).map((a) => a.orgId));
}

const sign = (userId: string) => createHmac("sha256", sessionSecret()).update(`alerts-stop:${userId}`).digest("hex").slice(0, 32);
export const alertsStopLink = (userId: string) => `${siteUrl()}/api/alerts/stop?u=${userId}&s=${sign(userId)}`;
export function verifyAlertsStop(userId: string, sig: string): boolean {
  const a = Buffer.from(sign(userId));
  const b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}
export async function stopAllAlerts(db: Db, userId: string) {
  await db.delete(t.alerts).where(eq(t.alerts.userId, userId));
}

type DigestItem = { org: string; title: string; kind: "opened" | "closing"; deadline: string | null; url: string | null };

/** What each person should hear about today. Pure apart from reading the database. */
export async function dueDigests(db: Db, now = new Date()): Promise<Map<string, { email: string; items: DigestItem[]; alertIds: number[] }>> {
  const today = now.toISOString().slice(0, 10);
  const soon = new Date(now.getTime() + CLOSING_SOON_DAYS * 86_400_000).toISOString().slice(0, 10);
  const rows = await db
    .select({ alertId: t.alerts.id, userId: t.alerts.userId, email: t.users.email, orgId: t.alerts.orgId, created: t.alerts.createdAt, lastSent: t.alerts.lastSentAt })
    .from(t.alerts)
    .innerJoin(t.users, eq(t.users.id, t.alerts.userId));
  const live = rows.filter((r) => !r.email.endsWith("@" + PLACEHOLDER_DOMAIN));
  if (!live.length) return new Map();
  const posts = await db
    .select({ orgId: t.postings.orgId, org: t.orgs.name, title: t.postings.title, status: t.postings.status, deadline: t.postings.deadline, url: t.postings.url, updatedAt: t.postings.updatedAt })
    .from(t.postings)
    .innerJoin(t.orgs, eq(t.orgs.id, t.postings.orgId))
    .where(inArray(t.postings.orgId, [...new Set(live.map((r) => r.orgId))]));
  const out = new Map<string, { email: string; items: DigestItem[]; alertIds: number[] }>();
  for (const r of live) {
    const since = r.lastSent ?? r.created;
    const items: DigestItem[] = [];
    for (const p of posts.filter((x) => x.orgId === r.orgId && x.status === "open")) {
      if (p.deadline && p.deadline < today) continue;
      // Closing soon: once per posting, the first run inside the window after the person last heard from us.
      const windowStart = p.deadline ? new Date(Date.parse(p.deadline) - CLOSING_SOON_DAYS * 86_400_000) : null;
      if (p.deadline && p.deadline <= soon && (!r.lastSent || (windowStart && r.lastSent < windowStart))) items.push({ org: p.org, title: p.title, kind: "closing", deadline: p.deadline, url: p.url });
      else if (p.updatedAt > since) items.push({ org: p.org, title: p.title, kind: "opened", deadline: p.deadline, url: p.url });
    }
    if (!items.length) continue;
    const entry = out.get(r.userId) ?? { email: r.email, items: [], alertIds: [] };
    entry.items.push(...items);
    entry.alertIds.push(r.alertId);
    out.set(r.userId, entry);
  }
  return out;
}

export function digestText(items: DigestItem[], stopUrl: string): { subject: string; text: string } {
  const opened = items.filter((i) => i.kind === "opened");
  const closing = items.filter((i) => i.kind === "closing");
  const line = (i: DigestItem) => `- ${i.org}: ${i.title}${i.deadline ? ` (closes ${i.deadline})` : ""}${i.url ? `\n  ${i.url}` : ""}`;
  const subject = closing.length
    ? `${closing[0].org}${closing.length > 1 ? ` and ${closing.length - 1} more` : ""} closing soon`
    : `${opened[0].org}${opened.length > 1 ? ` and ${opened.length - 1} more` : ""}: applications open`;
  const parts = [
    closing.length ? `Closing within ${CLOSING_SOON_DAYS} days:\n${closing.map(line).join("\n")}` : "",
    opened.length ? `Open now:\n${opened.map(line).join("\n")}` : "",
    `See every firm, and what other students are hearing back: ${siteUrl()}/live`,
    `Stop these emails: ${stopUrl}`,
  ].filter(Boolean);
  return { subject, text: parts.join("\n\n") };
}

export async function sendAlertDigests(db: Db, now = new Date()): Promise<{ due: number; sent: number }> {
  if (!emailConfigured()) return { due: 0, sent: 0 };
  const due = await dueDigests(db, now);
  let sent = 0;
  for (const [userId, d] of [...due].slice(0, MAX_EMAILS_PER_RUN)) {
    const { subject, text } = digestText(d.items, alertsStopLink(userId));
    if (await sendEmail({ to: d.email, subject, text })) {
      sent++;
      await db.update(t.alerts).set({ lastSentAt: now }).where(inArray(t.alerts.id, d.alertIds));
    }
  }
  return { due: due.size, sent };
}
