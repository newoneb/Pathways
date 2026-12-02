// Daily: opt-in yearly reminder emails (brief §9). Calls the token-protected route, like recompute.
export default async function reminders(): Promise<Response> {
  const base = (process.env.SITE_URL ?? process.env.URL ?? "").replace(/\/$/, "");
  const token = process.env.RECOMPUTE_TOKEN;
  if (!base || !token) {
    console.error("[reminders] SITE_URL/URL or RECOMPUTE_TOKEN missing; skipped");
    return new Response("not configured", { status: 500 });
  }
  const res = await fetch(`${base}/api/reminders/send`, { method: "POST", headers: { "x-recompute-token": token } });
  const body = await res.text();
  console.log(`[reminders] ${res.status} ${body.slice(0, 300)}`);
  return new Response(body, { status: res.ok ? 200 : 502 });
}

export const config = { schedule: "@daily" };
