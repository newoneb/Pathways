// Remembers a club invite while someone adds their path; they join when they confirm their email (D-058).
import { NextResponse } from "next/server";
import { CLUB_COOKIE } from "@/lib/clubs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const c = url.searchParams.get("c") ?? "";
  const res = NextResponse.redirect(new URL("/submit", url), { status: 303, headers: { "cache-control": "no-store", "netlify-cdn-cache-control": "no-store" } });
  if (/^[a-z0-9]{6,12}$/.test(c)) res.cookies.set(CLUB_COOKIE, c, { httpOnly: true, sameSite: "lax", secure: url.protocol === "https:", maxAge: 30 * 86400, path: "/" });
  return res;
}
