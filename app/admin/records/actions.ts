"use server";
// Record management actions (brief §9). Every action re-checks that the caller is a verified admin.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/admin";
import { getDb } from "@/lib/db";
import { addConsent, commitImport, deleteRecord, deleteRow, previewImport, revokeConsent, setReview, updateRecord, type ImportRow, type RowKind } from "@/lib/records";
import { currentUserId } from "@/lib/session";

async function admin() {
  const db = await getDb();
  const id = await currentUserId();
  if (!(await isAdmin(db, id))) throw new Error("Not authorized");
  return { db, id: id! };
}
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function updateRecordAction(form: FormData) {
  const { db } = await admin();
  const id = Number(str(form, "id"));
  await updateRecord(db, id, { gradYear: Number(str(form, "gradYear")) || undefined, majorCip2: str(form, "majorCip2"), gpaBand: str(form, "gpaBand"), degreeLevel: str(form, "degreeLevel"), provenance: str(form, "provenance"), reviewStatus: str(form, "reviewStatus") });
  revalidatePath(`/admin/records/${id}`);
}

export async function reviewAction(form: FormData) {
  const { db } = await admin();
  const status = str(form, "status");
  if (status !== "approved" && status !== "rejected" && status !== "pending") return;
  const ids = form.getAll("id").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  await setReview(db, ids, status);
  revalidatePath("/admin/records");
  for (const id of ids) revalidatePath(`/admin/records/${id}`);
}

export async function deleteRowAction(form: FormData) {
  const { db } = await admin();
  const kind = str(form, "kind") as RowKind;
  if (!["position", "attempt", "offer", "intention", "checkin"].includes(kind)) return;
  const id = Number(str(form, "profileId"));
  await deleteRow(db, id, kind, Number(str(form, "rowId")));
  revalidatePath(`/admin/records/${id}`);
}

export async function deleteRecordAction(form: FormData) {
  const { db } = await admin();
  if (str(form, "confirm") !== "delete") return;
  await deleteRecord(db, Number(str(form, "id")));
  redirect("/admin/records?deleted=1");
}

export async function consentAction(form: FormData) {
  const { db } = await admin();
  const id = Number(str(form, "profileId"));
  if (str(form, "revoke")) await revokeConsent(db, Number(str(form, "revoke")));
  else if (str(form, "evidence").length >= 4) await addConsent(db, id, str(form, "kind") || "founder_entry", str(form, "evidence"));
  revalidatePath(`/admin/records/${id}`);
}

/** CSV preview: validation and duplicate checks only, nothing is written. */
export async function previewImportAction(text: string): Promise<Omit<ImportRow, "input">[]> {
  const { db } = await admin();
  const rows = await previewImport(db, text.slice(0, 2_000_000));
  return rows.map(({ input: _input, ...rest }) => rest);
}

/** CSV commit: re-validates on the server (never trusts the preview) and imports rows that pass. */
export async function commitImportAction(text: string): Promise<{ imported: number; ids: number[] }> {
  const { db, id } = await admin();
  const rows = await previewImport(db, text.slice(0, 2_000_000));
  const result = await commitImport(db, rows, id);
  revalidatePath("/admin/records");
  return result;
}
