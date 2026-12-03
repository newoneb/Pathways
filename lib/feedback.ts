// "Did this change your plans?" (D-064): anonymous answers, kept as evidence that Exits changes real decisions.
import { desc, sql } from "drizzle-orm";
import * as t from "../db/schema";
import type { Db } from "./db";

export const ANSWERS = { changed: "It changed my plans", confirmed: "It confirmed my plans", no: "Not really" } as const;
export type Answer = keyof typeof ANSWERS;
export const NOTE_MAX = 500;

/** Page kinds that may carry the prompt; anything else is filed as "other" so the column stays tidy. */
const PAGE = /^(home|twins|compare|plan-b|radar|exits|school|live|tracker|satisfaction|report)(:[a-z0-9-]{1,60})?$/;

export function cleanFeedback(raw: { page?: unknown; answer?: unknown; note?: unknown }): { page: string; answer: Answer; note: string | null } | null {
  const answer = typeof raw.answer === "string" && raw.answer in ANSWERS ? (raw.answer as Answer) : null;
  if (!answer) return null;
  const page = typeof raw.page === "string" && PAGE.test(raw.page) ? raw.page : "other";
  const note = typeof raw.note === "string" ? raw.note.replace(/\s+/g, " ").trim().slice(0, NOTE_MAX) : "";
  return { page, answer, note: note || null };
}

export async function saveFeedback(db: Db, f: { page: string; answer: Answer; note: string | null }): Promise<void> {
  await db.insert(t.decisionFeedback).values(f);
}

/** Admin view: totals by answer, and the latest notes. */
export async function feedbackSummary(db: Db, limit = 50) {
  const totals = await db.select({ answer: t.decisionFeedback.answer, n: sql<number>`count(*)::int` }).from(t.decisionFeedback).groupBy(t.decisionFeedback.answer);
  const latest = await db.select().from(t.decisionFeedback).orderBy(desc(t.decisionFeedback.createdAt)).limit(limit);
  const count = (a: Answer) => Number(totals.find((x) => x.answer === a)?.n ?? 0);
  return { changed: count("changed"), confirmed: count("confirmed"), no: count("no"), latest };
}
