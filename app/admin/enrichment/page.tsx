// Enrichment import (D-050): licensed career data, imported only for people who agreed.
import { AdminNav, AdminOnly } from "@/components/AdminNav";
import { EnrichmentReview } from "@/components/EnrichmentReview";
import { isAdmin } from "@/lib/admin";
import { getDb } from "@/lib/db";
import { currentUserId } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Enrichment import · Admin", robots: { index: false } };

export default async function EnrichmentPage() {
  const db = await getDb();
  if (!(await isAdmin(db, await currentUserId()))) return <AdminOnly />;
  return (
    <div className="space-y-6">
      <h1 className="headline">Enrichment import</h1>
      <AdminNav current="/admin/enrichment" />
      <div className="max-w-[70ch] space-y-2 text-ink-2">
        <p>For career histories from a licensed enrichment provider (People Data Labs JSON). Only people who agreed may be imported: each needs a consent note, kept privately with the record.</p>
        <p>Names and profile links stay on this screen. They are never saved, and nothing is written until you press Import.</p>
      </div>
      <EnrichmentReview />
    </div>
  );
}
