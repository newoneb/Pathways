// Progressive profile (brief §9): add jobs, attempts, offers or an original ambition to your path.
import Link from "next/link";
import { PageHead } from "@/components/ExitsView";
import { SubmitForm } from "@/components/SubmitForm";
import { getDb } from "@/lib/db";
import { latestProfile } from "@/lib/profile";
import { cityOptions, trackOptions } from "@/lib/queries";
import { currentUserId } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add to your path", robots: { index: false } };

export default async function AddToPathPage() {
  const userId = await currentUserId();
  const db = await getDb();
  const profile = userId ? await latestProfile(db, userId) : null;
  if (!userId || !profile) {
    return (
      <div className="max-w-xl">
        <PageHead title="Add to your path" />
        <p className="mt-6">
          {userId ? (
            <Link href="/submit" className="font-semibold text-accent-ink underline">Add your path first</Link>
          ) : (
            <Link href="/login" className="font-semibold text-accent-ink underline">Sign in</Link>
          )}
        </p>
      </div>
    );
  }
  const tracks = await trackOptions(db);
  return (
    <div>
      <PageHead title="Add to your path">
        <p className="standfirst mt-4">A new job, another recruiting attempt, an offer you got or turned down. Add only what&apos;s new; the rest of your path stays as it is.</p>
      </PageHead>
      <div className="mt-10 max-w-2xl">
        <SubmitForm mode="append" tracks={tracks.map((t) => ({ id: t.id, name: t.name }))} initialSchool={null} referral={null} cities={await cityOptions(db)} />
      </div>
    </div>
  );
}
