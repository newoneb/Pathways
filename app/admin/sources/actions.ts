"use server";
// Job boards the opening watcher reads (D-068). Admin-only.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/admin";
import { findOrAddOrg } from "@/lib/auto-match";
import { getDb } from "@/lib/db";
import { defaultFetcher } from "@/lib/official";
import { currentUserId } from "@/lib/session";
import { JOB_KINDS, addSource, boardToken, runWatcher, setSourceEnabled } from "@/lib/watch";

async function admin() {
  const db = await getDb();
  if (!(await isAdmin(db, await currentUserId()))) throw new Error("Not authorized");
  return db;
}
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const done = (q: string) => {
  revalidatePath("/admin/sources");
  revalidatePath("/live");
  redirect(`/admin/sources?${q}`);
};

export async function addSourceAction(form: FormData) {
  const db = await admin();
  const kind = str(form, "kind");
  const token = boardToken(str(form, "token"));
  if (!(JOB_KINDS as readonly string[]).includes(kind) || !token) return done(`error=${encodeURIComponent("Pick the system and paste the board's name or link.")}`);
  const orgId = await findOrAddOrg(db, str(form, "orgName"), null);
  if (!orgId) return done(`error=${encodeURIComponent("Add the employer.")}`);
  await addSource(db, orgId, kind, token);
  done("saved=1");
}

export async function toggleSourceAction(form: FormData) {
  const db = await admin();
  await setSourceEnabled(db, Number(str(form, "id")), str(form, "enabled") === "1");
  done("saved=1");
}

export async function runStepAction(form: FormData) {
  const db = await admin();
  const step = str(form, "step");
  let result: string;
  try {
    result = JSON.stringify(await runWatcher(db, defaultFetcher(step === "list" ? 15_000 : 5_000), step)).slice(0, 600);
  } catch (err) {
    result = `failed: ${err instanceof Error ? err.message : String(err)}`;
  }
  done(`ran=${encodeURIComponent(result)}`);
}
