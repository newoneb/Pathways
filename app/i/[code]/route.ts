// Personal invite links (brief §10). Attribution is counted only in aggregate; nobody sees who invited whom.
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { countEvent } from "@/lib/events";

export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const url = new URL(req.url);
  if (!/^[a-f0-9]{8}$/.test(code)) return NextResponse.redirect(new URL("/", url), 303);
  await countEvent(await getDb(), "invite_view");
  return NextResponse.redirect(new URL(`/submit?ref=${encodeURIComponent(`invite:${code}`)}&via=invite`, url), 303);
}
