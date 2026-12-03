"use server";
// Board postings (D-056): what each firm has posted this cycle. Admin-only.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/admin";
import { deletePosting, savePosting } from "@/lib/board";
import { getDb } from "@/lib/db";
import { currentUserId } from "@/lib/session";

async function admin() {
  const db = await getDb();
  const id = await currentUserId();
  if (!(await isAdmin(db, id))) throw new Error("Not authorized");
  return { db, id: id! };
}
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function savePostingAction(form: FormData) {
  const { db, id } = await admin();
  const cycle = Number(str(form, "cycle"));
  const r = await savePosting(db, id, {
    id: Number(str(form, "id")) || null,
    orgName: str(form, "orgName"),
    orgId: Number(str(form, "orgId")) || null,
    trackId: Number(str(form, "trackId")) || null,
    cycleYear: cycle,
    title: str(form, "title"),
    url: str(form, "url") || null,
    status: str(form, "status"),
    opensOn: str(form, "opensOn") || null,
    deadline: str(form, "deadline") || null,
    note: str(form, "note") || null,
  });
  revalidatePath("/admin/postings");
  revalidatePath("/live");
  redirect(r.ok ? `/admin/postings?cycle=${cycle}&saved=1` : `/admin/postings?cycle=${cycle}&error=${encodeURIComponent(r.error)}`);
}

export async function deletePostingAction(form: FormData) {
  const { db } = await admin();
  await deletePosting(db, Number(str(form, "id")));
  revalidatePath("/admin/postings");
  revalidatePath("/live");
  redirect(`/admin/postings?cycle=${str(form, "cycle")}`);
}
