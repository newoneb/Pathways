// F6 share cards: "People with my profile end up in: [top 3]". The payload holds only aggregate
// labels and rounded percentages (no school, GPA or other identifying fields) and is signed so the
// image can't be made to say arbitrary things.
import { createHmac, timingSafeEqual } from "node:crypto";
import { sessionSecret } from "./env";

export type ShareItem = { label: string; pct: number };

const sign = (data: string) => createHmac("sha256", sessionSecret()).update(`share.${data}`).digest("base64url").slice(0, 22);

export function encodeShare(items: ShareItem[]): string {
  const clean = items.slice(0, 3).map((i) => ({ l: i.label.slice(0, 60), p: Math.max(0, Math.min(100, Math.round(i.pct))) }));
  const data = Buffer.from(JSON.stringify(clean)).toString("base64url");
  return `${data}.${sign(data)}`;
}

export function decodeShare(token: string | undefined | null): ShareItem[] | null {
  if (!token) return null;
  const [data, sig] = token.split(".");
  if (!data || !sig) return null;
  const a = Buffer.from(sign(data));
  const b = Buffer.from(sig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as { l: string; p: number }[];
    return parsed.slice(0, 3).map((x) => ({ label: String(x.l).slice(0, 60), pct: Number(x.p) }));
  } catch {
    return null;
  }
}
