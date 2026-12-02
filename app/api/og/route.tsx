// F6: Open Graph image for share links. Aggregate labels and rounded shares only.
import { ImageResponse } from "next/og";
import { decodeShare } from "@/lib/share";

export async function GET(req: Request) {
  const items = decodeShare(new URL(req.url).searchParams.get("d"));
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: "64px 72px", background: "#fbfbf8", color: "#121416", fontFamily: "serif", borderTop: "14px solid #121416" }}>
        <div style={{ fontSize: 40, fontWeight: 700, letterSpacing: -1 }}>Exits</div>
        <div style={{ fontSize: 58, marginTop: 18, lineHeight: 1.1 }}>People with my profile end up in:</div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 36, gap: 18 }}>
          {(items ?? [{ label: "Where people like you actually end up", pct: -1 }]).map((i, n) => (
            <div key={n} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: "2px solid #d9d9d3", paddingBottom: 12 }}>
              <div style={{ fontSize: 40 }}>{i.label}</div>
              {i.pct >= 0 ? <div style={{ fontSize: 48, color: "#0d6b4e" }}>{`${i.pct}%`}</div> : null}
            </div>
          ))}
        </div>
        <div style={{ marginTop: "auto", fontSize: 26, color: "#4a4f57" }}>Verified career paths. Every figure covers five people or more.</div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      // Each share link (?d=…) is a different image: never let Netlify's shared cache key it by path.
      headers: { "cache-control": "public, max-age=86400", "netlify-cdn-cache-control": "no-store", "netlify-vary": "query" },
    },
  );
}
