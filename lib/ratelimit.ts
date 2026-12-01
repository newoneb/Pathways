// Fixed-window rate limiting in Postgres (ARCHITECTURE.md C6): no Redis, works on serverless.
import { sql } from "drizzle-orm";
import type { Db } from "./db";
import { rowsOf } from "./db";

export async function rateLimit(db: Db, key: string, limit: number, windowMs: number, now = new Date()): Promise<{ ok: boolean; count: number }> {
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  const result = await db.execute(sql`
    insert into rate_limits (key, window_start, count) values (${key}, ${windowStart.toISOString()}, 1)
    on conflict (key, window_start) do update set count = rate_limits.count + 1
    returning count`);
  const count = Number(rowsOf<{ count: number }>(result)[0]?.count ?? 1);
  return { ok: count <= limit, count };
}

/** Client IP on Netlify (x-nf-client-connection-ip), behind proxies, or a fallback bucket. */
export function clientIp(headers: Headers): string {
  return headers.get("x-nf-client-connection-ip") ?? headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}
