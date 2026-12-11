// Report card images (D-063): wide (link previews), square (feeds) and story (Instagram, group chats).
// Drawn on the server from the same privacy-checked report as the page, so a card can't carry made-up numbers.
import { ImageResponse } from "next/og";
import { BRAND } from "@/lib/brand";
import { getDb } from "@/lib/db";
import { ON_EVERGREEN, ogArrow, ogDemoTag, ogWordmark } from "@/lib/og-brand";
import { OG_FONTS } from "@/lib/og-fonts";
import { cardRows, loadPlanBReport } from "@/lib/report";
import { demoInNumbers } from "@/lib/settings";

const SIZES = { wide: [1200, 630], square: [1080, 1080], story: [1080, 1920] } as const;
// The brand's social card (D-071): Evergreen ground, Ivory type, Growth for the numbers and the arrow.
const INK = BRAND.ivory, PAPER = BRAND.evergreen, SUB = ON_EVERGREEN.sub, RULE = ON_EVERGREEN.rule, ACCENT = BRAND.growth;

export async function GET(req: Request, { params }: { params: Promise<{ school: string; track: string }> }) {
  const { school, track } = await params;
  const url = new URL(req.url);
  const size = (url.searchParams.get("size") ?? "wide") as keyof typeof SIZES;
  const [w, h] = SIZES[size] ?? SIZES.wide;
  const db = await getDb();
  const view = await loadPlanBReport(db, school, track);
  const demo = await demoInNumbers(db).catch(() => false);
  if (view.status === "not_found") return new Response("Not found", { status: 404 });
  const { report } = view;
  const tall = h > w;
  const wide = w > h;
  const rows = cardRows(report.instead, wide ? 4 : tall ? 6 : 5);
  const who = report.scope === "school" && view.school ? view.school.name : report.scopeLabel;
  const headers: Record<string, string> = { "cache-control": "public, max-age=600", "netlify-cdn-cache-control": "no-store", "netlify-vary": "query" };
  if (url.searchParams.get("download")) headers["content-disposition"] = `attachment; filename="aheadways-plan-b-${school}-${track}-${size}.png"`;
  const s = (wideV: number, squareV: number, tallV: number) => (wide ? wideV : tall ? tallV : squareV);
  // The headline rates fill the card when the breakdown is short; each is shown only at five people or more.
  const rates = [
    { rate: report.later, label: `later got into ${view.track.name} anyway` },
    { rate: report.again, label: "would choose their path again" },
  ].filter((x) => x.rate.status === "ok") as { rate: { pct: number }; label: string }[];
  const showRates = rates.length > 0 && (tall || rows.length <= (wide ? 2 : 3));
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: s(44, 72, 110) + "px " + s(60, 72, 84) + "px", background: PAPER, color: INK, fontFamily: "Inter" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 32 }}>
          {ogWordmark(s(34, 40, 50))}
          {demo ? ogDemoTag(s(20, 22, 28)) : <div style={{ display: "flex", fontSize: s(20, 24, 28), color: SUB, maxWidth: s(760, 620, 620), textAlign: "right" }}>{`Recruiting report: ${who}`}</div>}
        </div>
        <div style={{ display: "flex", flexShrink: 0, fontSize: s(50, 66, 88), fontWeight: 700, lineHeight: 1.05, letterSpacing: s(-1.4, -1.9, -2.5), marginTop: s(22, 44, 74) }}>What happened when Plan A didn&apos;t work?</div>
        <div style={{ display: "flex", flexShrink: 0, fontSize: s(24, 30, 38), color: SUB, marginTop: s(10, 18, 28) }}>{`Where people who didn't get ${view.track.name} went instead`}</div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: s(18, 44, 80), flexGrow: showRates ? 0 : 1, gap: s(10, 22, 44) }}>
          {rows.length ? (
            rows.map((r) => (
              <div key={r.label} style={{ display: "flex", flexDirection: "column" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                  <div style={{ display: "flex", fontSize: s(26, 32, 40) }}>{r.label}</div>
                  <div style={{ display: "flex", fontSize: s(32, 44, 56), fontWeight: 700, color: ACCENT }}>{`${r.pct}%`}</div>
                </div>
                <div style={{ display: "flex", height: s(10, 14, 18), background: RULE, marginTop: 6 }}>
                  <div style={{ width: `${Math.max(2, r.pct)}%`, background: ACCENT }} />
                </div>
              </div>
            ))
          ) : (
            <div style={{ display: "flex", fontSize: s(30, 36, 44), color: SUB }}>Not enough paths yet. Add yours to unlock this report.</div>
          )}
        </div>
        {showRates ? (
          <div style={{ display: "flex", flexDirection: "column", borderTop: `2px solid ${RULE}`, paddingTop: s(10, 20, 32), marginTop: s(10, 28, 60) }}>
            <div style={{ display: "flex", fontSize: s(20, 24, 30), color: SUB }}>Of those who didn&apos;t get an offer</div>
            <div style={{ display: "flex", gap: s(40, 48, 56), marginTop: s(4, 8, 12) }}>
            {rates.map((x) => (
              <div key={x.label} style={{ display: "flex", flexDirection: "column", flex: 1 }}>
                <div style={{ display: "flex", fontSize: s(44, 64, 84), fontWeight: 700, color: ACCENT }}>{`${x.rate.pct}%`}</div>
                <div style={{ display: "flex", fontSize: s(20, 26, 32), color: SUB }}>{x.label}</div>
              </div>
            ))}
            </div>
          </div>
        ) : null}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 32, marginTop: "auto", paddingTop: s(12, 24, 40) }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: s(28, 34, 44), fontWeight: 700, letterSpacing: s(-0.6, -0.8, -1) }}>There is more than one way forward.</div>
            <div style={{ display: "flex", fontSize: s(18, 22, 26), color: SUB, marginTop: 10 }}>Verified career paths. Every figure covers five people or more.</div>
          </div>
          {ogArrow(s(64, 88, 120))}
        </div>
      </div>
    ),
    { width: w, height: h, fonts: OG_FONTS, headers },
  );
}
