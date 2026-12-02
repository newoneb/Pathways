// Anonymous daily counters for funnel metrics (F8): no user ids, no IPs.
import { sql } from "drizzle-orm";
import type { Db } from "./db";

export type EventName =
  | "wall_view" | "submit_complete" | "verify_complete" | "match_run" | "share_view"
  | "twins_run" | "compare_run" | "radar_run" | "tracker_update" | "checkin_complete" | "wrapped_created" | "wrapped_view" | "invite_view" | "admin_entry";

export async function countEvent(db: Db, name: EventName, now = new Date()): Promise<void> {
  const day = now.toISOString().slice(0, 10);
  try {
    await db.execute(sql`insert into daily_events (day, name, count) values (${day}, ${name}, 1)
      on conflict (day, name) do update set count = daily_events.count + 1`);
  } catch {
    // Metrics must never break a page.
  }
}
