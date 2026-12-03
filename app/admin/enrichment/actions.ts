"use server";
// Enrichment import actions (D-050). Admin-only; the file is re-read on the server at import time.
import { revalidatePath } from "next/cache";
import { isAdmin } from "@/lib/admin";
import { getDb } from "@/lib/db";
import { commitEnrichment, proposeImport, type Decision, type Proposed } from "@/lib/enrichment";
import { currentUserId } from "@/lib/session";

async function admin() {
  const db = await getDb();
  const id = await currentUserId();
  if (!(await isAdmin(db, id))) throw new Error("Not authorized");
  return { db, id: id! };
}

export async function proposeAction(text: string): Promise<{ ok: true; people: Proposed[] } | { ok: false; error: string }> {
  const { db } = await admin();
  try {
    return { ok: true, people: await proposeImport(db, text.slice(0, 20_000_000)) };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

export async function commitAction(text: string, decisions: Decision[]) {
  const { db, id } = await admin();
  const results = await commitEnrichment(db, text.slice(0, 20_000_000), decisions.slice(0, 2000), id);
  revalidatePath("/admin/records");
  return results;
}
