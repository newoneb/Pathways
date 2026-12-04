"use server";
// Editing your own path (D-053). Every action works only on the signed-in person's latest profile.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { addOwnClub, leaveClub } from "@/lib/clubs";
import { getDb } from "@/lib/db";
import { isRemovable, removeFromPath, updateAttempt, updateBasics, updateJobYears, updateOfferDecision, type EditResult } from "@/lib/path-edit";
import { currentUserId } from "@/lib/session";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => Number(str(f, k));

async function run(fn: (userId: string) => Promise<EditResult>, anchor: string) {
  const userId = await currentUserId();
  if (!userId) redirect("/login");
  const r = await fn(userId);
  revalidatePath("/account/path");
  revalidatePath("/account");
  redirect(r.ok ? `/account/path?saved=1#${anchor}` : `/account/path?error=${encodeURIComponent(r.error)}#${anchor}`);
}

export async function basicsAction(form: FormData) {
  const db = await getDb();
  const picked = str(form, "school");
  await run(
    (u) => updateBasics(db, u, { schoolId: picked ? Number(picked) : null, keepSchool: !picked && form.get("clearSchool") !== "on", gradYear: num(form, "gradYear"), degreeLevel: str(form, "degreeLevel"), majorCip2: str(form, "major"), gpaBand: str(form, "gpa") }),
    "basics",
  );
}

export async function jobAction(form: FormData) {
  const db = await getDb();
  const end = str(form, "end");
  await run((u) => updateJobYears(db, u, num(form, "id"), num(form, "start"), end ? Number(end) : null), "jobs");
}

export async function attemptAction(form: FormData) {
  const db = await getDb();
  await run((u) => updateAttempt(db, u, num(form, "id"), { cycleYear: num(form, "cycle"), stage: str(form, "stage"), outcome: str(form, "outcome") }), "attempts");
}

export async function offerAction(form: FormData) {
  const db = await getDb();
  await run((u) => updateOfferDecision(db, u, num(form, "id"), str(form, "decision")), "offers");
}

export async function removeAction(form: FormData) {
  const db = await getDb();
  const kind = str(form, "kind");
  const anchor = { position: "jobs", attempt: "attempts", offer: "offers", intention: "aims" }[kind] ?? "top";
  await run(async (u) => (isRemovable(kind) ? removeFromPath(db, u, kind, num(form, "id")) : { ok: false, error: "Can't remove that." }), anchor);
}

/** Adds a club to your path (D-070): one picked from the list, or a typed name at your school. */
export async function addClubAction(form: FormData) {
  const db = await getDb();
  const picked = str(form, "clubId");
  await run(async (u) => {
    const r = await addOwnClub(db, u, { clubId: /^\d+$/.test(picked) ? Number(picked) : null, name: str(form, "name") });
    return r.ok ? { ok: true } : r;
  }, "clubs");
}

export async function removeClubAction(form: FormData) {
  const db = await getDb();
  await run(async (u) => {
    await leaveClub(db, u, num(form, "club"));
    return { ok: true };
  }, "clubs");
}
