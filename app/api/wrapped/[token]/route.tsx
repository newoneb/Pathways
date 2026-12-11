// Wrapped card images: wide (link previews), square (feeds) and story (Instagram, group chats).
import { ImageResponse } from "next/og";
import { THEMES } from "@/components/WrappedCard";
import { getDb } from "@/lib/db";
import { ogDemoTag, ogWordmark } from "@/lib/og-brand";
import { OG_FONTS } from "@/lib/og-fonts";
import { demoInNumbers } from "@/lib/settings";
import { getCard } from "@/lib/wrapped";

const SIZES = { wide: [1200, 630], square: [1080, 1080], story: [1080, 1920] } as const;

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const url = new URL(req.url);
  const size = (url.searchParams.get("size") ?? "wide") as keyof typeof SIZES;
  const [w, h] = SIZES[size] ?? SIZES.wide;
  const card = await getCard(await getDb(), token);
  if (!card) return new Response("Not found", { status: 404 });
  const c = THEMES[card.theme];
  const demo = await demoInNumbers(await getDb()).catch(() => false);
  const tall = h > w;
  const wide = w > h;
  const items = card.items.slice(0, wide ? 5 : 8);
  const headers: Record<string, string> = { "cache-control": "public, max-age=300", "netlify-cdn-cache-control": "no-store", "netlify-vary": "query" };
  if (url.searchParams.get("download")) headers["content-disposition"] = `attachment; filename="aheadways-wrapped-${card.cycle}-${size}.png"`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: tall ? "120px 90px" : wide ? "48px 64px" : "80px 80px", background: c.bg, color: c.fg, fontFamily: "Inter" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          {ogWordmark(tall ? 52 : 36, c.fg)}
          {demo ? ogDemoTag(tall ? 30 : 20) : null}
        </div>
        <div style={{ display: "flex", fontSize: tall ? 92 : wide ? 52 : 72, lineHeight: 1.05, marginTop: tall ? 48 : wide ? 18 : 32, fontWeight: 700, letterSpacing: tall ? -2.6 : -1.5 }}>{card.headline}</div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: tall ? 80 : wide ? 24 : 48, flexGrow: 1 }}>
          {items.map((i) => (
            <div key={i.label} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 24, borderBottom: `2px solid ${c.rule}`, padding: tall ? "26px 0" : wide ? "8px 0" : "18px 0" }}>
              <div style={{ display: "flex", fontSize: tall ? 40 : wide ? 26 : 34, color: c.sub }}>{i.label}</div>
              <div style={{ display: "flex", fontSize: tall ? 72 : wide ? 40 : 56, color: c.accent, fontWeight: 700 }}>{i.value}</div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", fontSize: tall ? 34 : 24, color: c.sub }}>Make yours at Aheadways: where people like you actually ended up.</div>
      </div>
    ),
    { width: w, height: h, fonts: OG_FONTS, headers },
  );
}
