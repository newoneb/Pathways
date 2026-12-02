// Bulk CSV import (brief §9) with validation, duplicate detection and required consent notes.
import { AdminNav, AdminOnly } from "@/components/AdminNav";
import { ImportForm } from "@/components/ImportForm";
import { isAdmin } from "@/lib/admin";
import { getDb } from "@/lib/db";
import { CSV_TEMPLATE } from "@/lib/records";
import { currentUserId } from "@/lib/session";
import { commitImportAction, previewImportAction } from "../records/actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "CSV import · Admin", robots: { index: false } };

export default async function ImportPage() {
  const db = await getDb();
  if (!(await isAdmin(db, await currentUserId()))) return <AdminOnly />;
  return (
    <div className="space-y-6">
      <h1 className="headline">CSV import</h1>
      <AdminNav current="/admin/import" />
      <div className="max-w-[70ch] space-y-2 text-ink-2">
        <p>One row per person, up to three jobs and two recruiting attempts. Start from the template (it opens in Google Sheets or Excel). Every row needs a consent note saying how and when the person agreed.</p>
        <p>GPA can be a number (stored only as its band). Employers and roles are matched to the directory; anything that doesn&apos;t match goes to the review queue. Nothing is written until you press Import, and duplicates are never imported.</p>
      </div>
      <ImportForm preview={previewImportAction} commit={commitImportAction} template={CSV_TEMPLATE} />
    </div>
  );
}
