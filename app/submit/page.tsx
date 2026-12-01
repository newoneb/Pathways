import { SubmitForm } from "@/components/SubmitForm";
import { getDb } from "@/lib/db";
import { schoolById, trackOptions } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add your path", description: "Share what you tried for and how it went. Anonymous, under 3 minutes, and it unlocks full breakdowns for 30 days." };

export default async function SubmitPage({ searchParams }: { searchParams: Promise<{ school?: string; ref?: string }> }) {
  const sp = await searchParams;
  const db = await getDb();
  const tracks = await trackOptions(db);
  const school = sp.school && /^\d+$/.test(sp.school) ? await schoolById(db, Number(sp.school)) : null;
  return (
    <div>
      <h1 className="text-4xl font-semibold">Add your path</h1>
      <p className="mt-2 text-muted">Under 3 minutes. Anonymous. It unlocks full breakdowns for 30 days and helps the next person find their Plan B.</p>
      <div className="mt-6">
        <SubmitForm
          tracks={tracks.map((t) => ({ id: t.id, name: t.name }))}
          initialSchool={school ? { id: school.id, label: school.name } : null}
          referral={sp.ref ? sp.ref.slice(0, 60) : null}
        />
      </div>
    </div>
  );
}
