// Recruiting Wrapped (brief §6, D-042): a person's own recruiting season, summarised. Only the owner can
// create a card, every field is opt-in, firm names are off unless ticked, and the card is a frozen copy
// of just those fields. Revoking it makes the link and image stop working.
import { and, desc, eq, isNull } from "drizzle-orm";
import * as t from "../db/schema";
import type { Db } from "./db";
import { eventsFor, funnel, listApps, listConversations } from "./tracker";
import type { CardData, WrappedStats } from "./wrapped-card";
export { FIELDS, buildCard, type CardData, type WrappedStats } from "./wrapped-card";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];



export async function wrappedStats(db: Db, userId: string, cycle: number): Promise<WrappedStats> {
  const apps = (await listApps(db, userId)).filter((a) => a.cycleYear === cycle);
  const events = await eventsFor(db, userId);
  const ids = apps.map((a) => a.id);
  const f = funnel(apps, events, ids);
  const convs = (await listConversations(db, userId)).filter((c) => Number(c.occurredOn.slice(0, 4)) === cycle || (c.applicationId !== null && ids.includes(c.applicationId)));
  const months = new Map<string, number>();
  for (const e of events) if (ids.includes(e.applicationId) && e.stage === "applied") months.set(e.on.slice(5, 7), (months.get(e.on.slice(5, 7)) ?? 0) + 1);
  const busiest = [...months].sort((a, b) => b[1] - a[1])[0];
  const spans = ids.map((id) => {
    const ev = events.filter((e) => e.applicationId === id).map((e) => Date.parse(e.on));
    return ev.length > 1 ? Math.round((Math.max(...ev) - Math.min(...ev)) / 86_400_000) : 0;
  });
  const offerEvents = events.filter((e) => ids.includes(e.applicationId) && e.stage === "offer").map((e) => e.on).sort();
  const accepted = apps.find((a) => a.stage === "accepted");
  const trackCounts = new Map<string, number>();
  for (const a of apps) if (a.track) trackCounts.set(a.track, (trackCounts.get(a.track) ?? 0) + 1);
  const tracks = [...trackCounts].sort((a, b) => b[1] - a[1]).map(([n]) => n);
  const pivot = accepted?.track && tracks[0] && accepted.track !== tracks[0] ? `Went in for ${tracks[0]}, came out with ${accepted.track}` : null;
  return {
    cycle,
    applications: f.applied, firms: new Set(apps.map((a) => a.orgName.toLowerCase())).size, tests: f.tests, firstRounds: f.firstRounds, finals: f.finals, offers: f.offers,
    rejections: f.rejected, conversations: convs.length, referrals: f.referrals,
    busiestMonth: busiest ? MONTHS[Number(busiest[0]) - 1] : null,
    longestDays: spans.length && Math.max(...spans) > 0 ? Math.max(...spans) : null,
    acceptedFirm: accepted?.orgName ?? null,
    offerFirms: apps.filter((a) => ["offer", "accepted", "declined"].includes(a.stage)).map((a) => a.orgName),
    tracks, pivot,
    firstOfferMonth: offerEvents[0] ? MONTHS[Number(offerEvents[0].slice(5, 7)) - 1] : null,
  };
}

export async function createCard(db: Db, userId: string, data: CardData): Promise<string> {
  const token = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  await db.insert(t.wrappedCards).values({ token, userId, cycleYear: data.cycle, data: data as unknown as Record<string, unknown> });
  await db.insert(t.consents).values({ userId, kind: "wrapped_share", method: "web_form" });
  return token;
}

export async function getCard(db: Db, token: string): Promise<CardData | null> {
  if (!/^[a-f0-9]{16}$/.test(token)) return null;
  const [c] = await db.select().from(t.wrappedCards).where(and(eq(t.wrappedCards.token, token), isNull(t.wrappedCards.revokedAt)));
  return c ? (c.data as unknown as CardData) : null;
}

export async function myCards(db: Db, userId: string) {
  return db.select().from(t.wrappedCards).where(and(eq(t.wrappedCards.userId, userId), isNull(t.wrappedCards.revokedAt))).orderBy(desc(t.wrappedCards.createdAt));
}

export async function revokeCard(db: Db, userId: string, token: string) {
  await db.update(t.wrappedCards).set({ revokedAt: new Date() }).where(and(eq(t.wrappedCards.token, token), eq(t.wrappedCards.userId, userId)));
}
