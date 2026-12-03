// Report card images (D-063): wide (link previews), square (feeds) and story (Instagram, group chats).
// Drawn on the server from the same privacy-checked report as the page, so a card can't carry made-up numbers.
import { ImageResponse } from "next/og";
import { getDb } from "@/lib/db";
import { cardRows, loadPlanBReport } from "@/lib/report";

const SIZES = { wide: [1200, 630], square: [1080, 1080], story: [1080, 1920] } as const;
const INK = "#121416", PAPER = "#fbfbf8", SUB = "#4a4f57", RULE = "#d9d9d3", ACCENT = "#0d6b4e";

export async function GET(req: Request, { params }: { params: Promise<{ school: string; track: string }> }) {
  const { school, track } = await params;
  const url = new URL(req.url);
  const size = (url.searchParams.get("size") ?? "wide") as keyof typeof SIZES;
  const [w, h] = SIZES[size] ?? SIZES.wide;
  const view = await loadPlanBReport(await getDb(), school, track);
  if (view.status === "not_found") return new Response("Not found", { status: 404 });
  const { report } = view;
  const tall = h > w;
  const wide = w > h;
  const rows = cardRows(report.instead, wide ? 4 : tall ? 6 : 5);
  const who = (report.scope === "school" && view.school ? view.school.name : report.scopeLabel).toUpperCase();
  const headers: Record<string, string> = { "cache-control": "public, max-age=600", "netlify-cdn-cache-control": "no-store", "netlify-vary": "query" };
  if (url.searchParams.get("download")) headers["content-disposition"] = `attachment; filename="exits-plan-b-${school}-${track}-${size}.png"`;
  const s = (wideV: number, squareV: number, tallV: number) => (wide ? wideV : tall ? tallV : squareV);
  // The headline rates fill the card when the breakdown is short; each is shown only at five people or more.
  const rates = [
    { rate: report.later, label: `later got into ${view.track.name} anyway` },
    { rate: report.again, label: "would choose their path again" },
  ].filter((x) => x.rate.status === "ok") as { rate: { pct: number }; label: string }[];
  const showRates = rates.length > 0 && (tall || rows.length <= (wide ? 2 : 3));
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: s(44, 72, 110) + "px " + s(60, 72, 84) + "px", background: PAPER, color: INK, fontFamily: "serif", borderTop: `${s(12, 16, 20)}px solid ${INK}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", fontFamily: "sans-serif" }}>
          <div style={{ fontSize: s(30, 36, 44), fontWeight: 700, letterSpacing: 2 }}>EXITS.</div>
          <div style={{ fontSize: s(18, 22, 26), color: SUB, letterSpacing: 1.5, maxWidth: s(820, 720, 720), textAlign: "right" }}>{`${who} · RECRUITING REPORT`}</div>
        </div>
        <div style={{ display: "flex", flexShrink: 0, fontSize: s(50, 66, 88), fontWeight: 700, lineHeight: 1.05, marginTop: s(18, 40, 70) }}>What happened when Plan A didn&apos;t work?</div>
        <div style={{ display: "flex", flexShrink: 0, fontSize: s(24, 30, 38), color: SUB, marginTop: s(10, 18, 28) }}>{`Where people who didn't get ${view.track.name} went instead`}</div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: s(18, 44, 80), flexGrow: showRates ? 0 : 1, gap: s(10, 22, 44) }}>
          {rows.length ? (
            rows.map((r) => (
              <div key={r.label} style={{ display: "flex", flexDirection: "column" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                  <div style={{ fontSize: s(26, 32, 40) }}>{r.label}</div>
                  <div style={{ fontSize: s(32, 44, 56), fontWeight: 700, color: ACCENT }}>{`${r.pct}%`}</div>
                </div>
                <div style={{ display: "flex", height: s(10, 14, 18), background: RULE, marginTop: 6 }}>
                  <div style={{ width: `${Math.max(2, r.pct)}%`, background: ACCENT }} />
                </div>
              </div>
            ))
          ) : (
            <div style={{ fontSize: s(30, 36, 44), color: SUB }}>Not enough paths yet. Add yours to unlock this report.</div>
          )}
        </div>
        {showRates ? (
          <div style={{ display: "flex", flexDirection: "column", borderTop: `2px solid ${RULE}`, paddingTop: s(10, 20, 32), marginTop: s(10, 28, 60) }}>
            <div style={{ fontSize: s(18, 22, 28), color: SUB, fontFamily: "sans-serif", letterSpacing: 1 }}>OF THOSE WHO DIDN&apos;T GET AN OFFER</div>
            <div style={{ display: "flex", gap: s(40, 48, 56), marginTop: s(4, 8, 12) }}>
            {rates.map((x) => (
              <div key={x.label} style={{ display: "flex", flexDirection: "column", flex: 1 }}>
                <div style={{ fontSize: s(44, 64, 84), fontWeight: 700, color: ACCENT }}>{`${x.rate.pct}%`}</div>
                <div style={{ fontSize: s(20, 26, 32), color: SUB }}>{x.label}</div>
              </div>
            ))}
            </div>
          </div>
        ) : null}
        <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", paddingTop: s(12, 24, 40) }}>
          <div style={{ fontSize: s(26, 32, 42), fontStyle: "italic" }}>Your first choice doesn&apos;t have to be your final destination.</div>
          <div style={{ fontSize: s(18, 22, 26), color: SUB, marginTop: 10, fontFamily: "sans-serif" }}>Verified career paths · every figure covers five people or more</div>
        </div>
      </div>
    ),
    { width: w, height: h, headers },
  );
}
