// F6: Open Graph image for share links. Aggregate labels and rounded shares only (at most three, lib/share).
import { ImageResponse } from "next/og";
import { BRAND } from "@/lib/brand";
import { getDb } from "@/lib/db";
import { ON_EVERGREEN, ogArrow, ogDemoTag, ogWordmark } from "@/lib/og-brand";
import { OG_FONTS } from "@/lib/og-fonts";
import { demoInNumbers } from "@/lib/settings";
import { decodeShare } from "@/lib/share";

export async function GET(req: Request) {
  const items = decodeShare(new URL(req.url).searchParams.get("d"));
  const demo = await demoInNumbers(await getDb()).catch(() => false);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: "56px 72px", background: BRAND.evergreen, color: BRAND.ivory, fontFamily: "Inter" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          {ogWordmark(40)}
          {demo ? ogDemoTag(22) : null}
        </div>
        <div style={{ display: "flex", fontSize: 58, fontWeight: 700, marginTop: 34, lineHeight: 1.06, letterSpacing: -1.6 }}>People with my profile end up in:</div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 30, gap: 16 }}>
          {(items ?? [{ label: "Where people like you actually end up", pct: -1 }]).map((i, n) => (
            <div key={n} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 32, borderBottom: `2px solid ${ON_EVERGREEN.rule}`, paddingBottom: 12 }}>
              <div style={{ display: "flex", fontSize: 36 }}>{i.label}</div>
              {i.pct >= 0 ? <div style={{ display: "flex", fontSize: 46, fontWeight: 700, color: BRAND.growth }}>{`${i.pct}%`}</div> : null}
            </div>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: "auto" }}>
          <div style={{ display: "flex", fontSize: 24, color: ON_EVERGREEN.sub }}>Verified career paths. Every figure covers five people or more.</div>
          {ogArrow(56)}
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      fonts: OG_FONTS,
      // Each share link (?d=…) is a different image: never let Netlify's shared cache key it by path.
      headers: { "cache-control": "public, max-age=86400", "netlify-cdn-cache-control": "no-store", "netlify-vary": "query" },
    },
  );
}
