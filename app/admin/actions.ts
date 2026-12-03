"use server";
// F8 admin actions. Every action re-checks that the caller is a verified admin.
import { revalidatePath } from "next/cache";
import { addGroup, addOrg, addRole, addTrack, isAdmin, resolveFlag, resolveNormalization } from "@/lib/admin";
import { getDb } from "@/lib/db";
import { autoResolveQueue } from "@/lib/auto-match";
import { recompute } from "@/lib/recompute";
import { currentUserId } from "@/lib/session";
import { ORG_TYPES } from "@/lib/taxonomy";

async function admin() {
  const db = await getDb();
  if (!(await isAdmin(db, await currentUserId()))) throw new Error("Not authorized");
  return db;
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function recomputeNow() {
  await recompute(await admin());
  revalidatePath("/admin");
}

/** Clears the review queue with the automatic rules (D-055), then rebuilds the public numbers. */
export async function autoResolveAction() {
  const db = await admin();
  await autoResolveQueue(db);
  await recompute(db);
  revalidatePath("/admin");
}

export async function flagAction(form: FormData) {
  const status = str(form, "status");
  if (status !== "dismissed" && status !== "removed") return;
  await resolveFlag(await admin(), Number(str(form, "id")), status);
  revalidatePath("/admin");
}

export async function normalizationAction(form: FormData) {
  const chosen = str(form, "chosenId");
  await resolveNormalization(await admin(), Number(str(form, "id")), chosen ? Number(chosen) : null);
  revalidatePath("/admin");
}

export async function addOrgAction(form: FormData) {
  const type = str(form, "type");
  if (!str(form, "name") || !(ORG_TYPES as readonly string[]).includes(type)) return;
  await addOrg(await admin(), { name: str(form, "name"), type, naics2: str(form, "naics2"), aliases: str(form, "aliases").split(",").map((a) => a.trim()).filter(Boolean) });
  revalidatePath("/admin");
}

export async function addGroupAction(form: FormData) {
  if (!str(form, "name")) return;
  await addGroup(await admin(), Number(str(form, "orgId")), str(form, "name"));
  revalidatePath("/admin");
}

export async function addRoleAction(form: FormData) {
  if (!str(form, "name") || !str(form, "family")) return;
  await addRole(await admin(), { name: str(form, "name"), family: str(form, "family"), socCode: str(form, "soc") });
  revalidatePath("/admin");
}

export async function addTrackAction(form: FormData) {
  if (!str(form, "name")) return;
  await addTrack(await admin(), { name: str(form, "name"), targetFamily: str(form, "family") });
  revalidatePath("/admin");
}
