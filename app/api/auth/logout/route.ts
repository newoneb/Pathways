import { NextResponse } from "next/server";
import { clearCookies } from "@/lib/session";

export async function POST(req: Request) {
  await clearCookies();
  return NextResponse.redirect(new URL("/", req.url), 303);
}
