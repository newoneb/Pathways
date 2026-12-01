// F6: Open Graph image for share links. Aggregate labels and rounded shares only.
import { ImageResponse } from "next/og";
import { decodeShare } from "@/lib/share";

export async function GET(req: Request) {
  const items = decodeShare(new URL(req.url).searchParams.get("d"));
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: "64px 72px", background: "#faf8f3", color: "#16181d", fontFamily: "serif" }}>
        <div style={{ fontSize: 30, color: "#5b5f69", letterSpacing: 2 }}>EXITS</div>
        <div style={{ fontSize: 58, marginTop: 18, lineHeight: 1.1 }}>People with my profile end up in:</div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 36, gap: 18 }}>
          {(items ?? [{ label: "Where people like you actually end up", pct: -1 }]).map((i, n) => (
            <div key={n} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: "2px solid #e2ddd2", paddingBottom: 12 }}>
              <div style={{ fontSize: 40 }}>{i.label}</div>
              {i.pct >= 0 ? <div style={{ fontSize: 48, color: "#1f4e79" }}>{`${i.pct}%`}</div> : null}
            </div>
          ))}
        </div>
        <div style={{ marginTop: "auto", fontSize: 26, color: "#5b5f69" }}>Real paths, including Plan B. Aggregates of 5+ verified people.</div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
