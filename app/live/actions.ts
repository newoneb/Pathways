"use server";
// Board buttons (D-056/D-057): track a firm, or get emailed when it opens or is about to close.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { addAlert, removeAlert } from "@/lib/alerts";
import { trackFromBoard } from "@/lib/board";
import { getDb } from "@/lib/db";
import { currentUserId } from "@/lib/session";

const back = (form: FormData) => {
  const v = String(form.get("back") ?? "/live");
  return v.startsWith("/live") || v === "/account" ? v : "/live";
};

async function signedIn() {
  const userId = await currentUserId();
  if (!userId) redirect("/login?next=/live&why=track");
  return userId;
}

export async function trackAction(form: FormData) {
  const userId = await signedIn();
  await trackFromBoard(await getDb(), userId, Number(form.get("org")), Number(form.get("cycle")));
  revalidatePath("/live");
  redirect(back(form));
}

export async function alertAction(form: FormData) {
  const userId = await signedIn();
  const db = await getDb();
  const orgId = Number(form.get("org"));
  if (form.get("off") === "1") await removeAlert(db, userId, orgId);
  else await addAlert(db, userId, orgId);
  revalidatePath("/live");
  redirect(back(form));
}
