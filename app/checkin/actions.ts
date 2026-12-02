"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { countEvent } from "@/lib/events";
import { latestProfile } from "@/lib/profile";
import { currentUserId } from "@/lib/session";
import { saveCheckin } from "@/lib/satisfaction";

export async function checkinAction(form: FormData): Promise<void> {
  const userId = await currentUserId();
  if (!userId) throw new Error("Sign in first.");
  const db = await getDb();
  const profile = await latestProfile(db, userId);
  if (!profile) throw new Error("Add your path first.");
  const num = (k: string) => (form.get(k) === null || form.get(k) === "" ? null : Number(form.get(k)));
  await saveCheckin(db, profile.id, {
    positionId: num("positionId"), chooseAgain: String(form.get("again") ?? ""), expectations: num("expectations"), compSatisfaction: num("pay"), workLife: num("workLife"), growth: num("growth"),
    leaveIntent: form.get("leave") ? String(form.get("leave")) : null, altTrackId: num("alt"),
  });
  await countEvent(db, "checkin_complete");
  revalidatePath("/checkin");
}
