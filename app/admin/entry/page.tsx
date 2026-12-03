// Founder data entry (brief §9): the contribution form in admin mode, with consent and provenance.
import { AdminNav, AdminOnly } from "@/components/AdminNav";
import { SubmitForm } from "@/components/SubmitForm";
import { isAdmin } from "@/lib/admin";
import { getDb } from "@/lib/db";
import { cityOptions, trackOptions } from "@/lib/queries";
import { currentUserId } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "New entry · Admin", robots: { index: false } };

export default async function EntryPage() {
  const db = await getDb();
  if (!(await isAdmin(db, await currentUserId()))) return <AdminOnly />;
  const tracks = await trackOptions(db);
  return (
    <div className="space-y-6">
      <h1 className="headline">New entry</h1>
      <AdminNav current="/admin/entry" />
      <p className="max-w-[65ch] text-ink-2">Enter a career history someone shared with you. Partial is fine: add what they told you. Record how they agreed; it is stored privately with the record.</p>
      <SubmitForm mode="admin" tracks={tracks.map((t) => ({ id: t.id, name: t.name, slug: t.slug }))} initialSchool={null} referral="founder" cities={await cityOptions(db)} />
    </div>
  );
}
