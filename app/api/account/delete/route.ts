import { NextResponse } from "next/server";
// One-click deletion (spec §14.6): removes the account and everything submitted, then recomputes.
import { deleteAccount } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { recompute } from "@/lib/recompute";
import { clearCookies, currentUserId } from "@/lib/session";

export async function POST(req: Request) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.redirect(new URL("/login", req.url), 303);
  const db = await getDb();
  await deleteAccount(db, userId);
  try {
    await recompute(db);
  } catch (err) {
    console.error("recompute after deletion failed; the hourly job will catch up", err);
  }
  await clearCookies();
  return NextResponse.redirect(new URL("/?deleted=1", req.url), 303);
}
