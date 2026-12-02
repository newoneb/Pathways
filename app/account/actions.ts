"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { confirmOwnProfile, setReminders } from "@/lib/profile";
import { currentUserId } from "@/lib/session";

export async function confirmProfileAction(form: FormData) {
  const userId = await currentUserId();
  if (!userId) return;
  await confirmOwnProfile(await getDb(), userId, Number(form.get("profileId")));
  revalidatePath("/account");
}

export async function remindersAction(form: FormData) {
  const userId = await currentUserId();
  if (!userId) return;
  await setReminders(await getDb(), userId, form.get("on") === "1");
  revalidatePath("/account");
}
