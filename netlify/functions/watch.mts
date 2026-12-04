// Hourly opening watcher (D-068): reads the community internship list and employers' public job boards,
// and looks for a few more boards. Each step is its own call to the token-protected route.
export default async function watch(): Promise<Response> {
  const base = (process.env.SITE_URL ?? process.env.URL ?? "").replace(/\/$/, "");
  const token = process.env.RECOMPUTE_TOKEN;
  if (!base || !token) {
    console.error("[watch] SITE_URL/URL or RECOMPUTE_TOKEN missing; skipped");
    return new Response("not configured", { status: 500 });
  }
  // In parallel: each step writes its own feed's postings, and together they must finish inside this
  // function's own 30-second limit (each route call stops itself well before 26 seconds).
  const out = await Promise.all(
    ["list", "boards", "discover"].map(async (step) => {
      const res = await fetch(`${base}/api/watch/run?step=${step}`, { method: "POST", headers: { "x-recompute-token": token } }).catch((e: unknown) => new Response(String(e), { status: 599 }));
      const body = await res.text();
      return `${step}: ${res.status} ${body.slice(0, 400)}`;
    }),
  );
  console.log(`[watch] ${out.join(" | ")}`);
  return new Response(out.join("\n"));
}

export const config = { schedule: "15 * * * *" };
