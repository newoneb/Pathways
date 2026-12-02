"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { countEvent } from "@/lib/events";
import { currentUserId } from "@/lib/session";
import { buildCard, createCard, revokeCard, wrappedStats } from "@/lib/wrapped";

export async function createCardAction(input: { cycle: number; fields: string[]; theme: string; headline: string }): Promise<string> {
  const userId = await currentUserId();
  if (!userId) throw new Error("Sign in first.");
  const db = await getDb();
  // Rebuilt on the server from the owner's own data: a client can choose fields, never values.
  const stats = await wrappedStats(db, userId, input.cycle);
  const token = await createCard(db, userId, buildCard(stats, input.fields, input.theme, input.headline));
  await countEvent(db, "wrapped_created");
  revalidatePath("/wrapped");
  return token;
}

export async function revokeCardAction(token: string) {
  const userId = await currentUserId();
  if (!userId) return;
  await revokeCard(await getDb(), userId, token);
  revalidatePath("/wrapped");
}
