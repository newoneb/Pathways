"use server";
// Tracker actions: the signed-in person's own data only; every action checks the session.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { countEvent } from "@/lib/events";
import { createBasicProfile } from "@/lib/profile";
import { currentUserId } from "@/lib/session";
import { OFFER_REASONS } from "@/lib/taxonomy";
import { addApp, addConversation, deleteApp, deleteConversation, recordOffer, setStage, updateApp } from "@/lib/tracker";

async function me() {
  const id = await currentUserId();
  if (!id) throw new Error("Sign in first.");
  return { db: await getDb(), id };
}
const done = () => revalidatePath("/tracker");

export async function addAppAction(input: { orgId: number | null; orgName: string; trackId: number | null; cycleYear: number; stage: string; on: string; referral: boolean }) {
  const { db, id } = await me();
  await addApp(db, id, input);
  await countEvent(db, "tracker_update");
  done();
}
export async function setStageAction(appId: number, stage: string) {
  const { db, id } = await me();
  await setStage(db, id, appId, stage);
  await countEvent(db, "tracker_update");
  done();
}
export async function updateAppAction(appId: number, f: { referral?: boolean; note?: string }) {
  const { db, id } = await me();
  await updateApp(db, id, appId, f);
  done();
}
export async function deleteAppAction(appId: number) {
  const { db, id } = await me();
  await deleteApp(db, id, appId);
  done();
}
export async function addConversationAction(input: { orgId: number | null; orgName: string; kind: string; on: string; ledToReferral: boolean; applicationId: number | null }) {
  const { db, id } = await me();
  await addConversation(db, id, input);
  done();
}
export async function deleteConversationAction(convId: number) {
  const { db, id } = await me();
  await deleteConversation(db, id, convId);
  done();
}
export async function recordOfferAction(appId: number, f: { decision: string; reasons: string[]; compBand: string | null }): Promise<{ ok: boolean; error?: string }> {
  const { db, id } = await me();
  try {
    await recordOffer(db, id, appId, { decision: f.decision, reasons: f.reasons.filter((r) => (OFFER_REASONS as readonly string[]).includes(r)), compBand: f.compBand });
    done();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
export async function basicProfileAction(form: FormData): Promise<void> {
  const { db, id } = await me();
  const n = (k: string) => Number(form.get(k));
  try {
    await createBasicProfile(db, id, { schoolId: form.get("school") ? n("school") : null, gradYear: n("gradYear"), degreeLevel: String(form.get("degreeLevel") ?? "bachelors"), majorCip2: String(form.get("major") ?? ""), gpaBand: String(form.get("gpa") ?? ""), attestAdult: form.get("attest") === "on" });
  } catch (e) {
    redirect(`/tracker?error=${encodeURIComponent(e instanceof Error ? e.message : "Something went wrong.")}`);
  }
  done();
}
