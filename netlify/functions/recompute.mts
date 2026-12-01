// Hourly recompute of every aggregate table (ARCHITECTURE.md §5: public pages read only aggregates).
// Runs on published deploys only. It calls the token-protected route so there is one code path
// for cron, admin and e2e. Needs RECOMPUTE_TOKEN (and SITE_URL, or Netlify's URL) at runtime.
export default async function recompute(): Promise<Response> {
  const base = (process.env.SITE_URL ?? process.env.URL ?? "").replace(/\/$/, "");
  const token = process.env.RECOMPUTE_TOKEN;
  if (!base || !token) {
    console.error("[recompute] SITE_URL/URL or RECOMPUTE_TOKEN missing; skipped");
    return new Response("not configured", { status: 500 });
  }
  const res = await fetch(`${base}/api/recompute`, { method: "POST", headers: { "x-recompute-token": token } });
  const body = await res.text();
  console.log(`[recompute] ${res.status} ${body.slice(0, 500)}`);
  return new Response(body, { status: res.ok ? 200 : 502 });
}

export const config = { schedule: "@hourly" };
