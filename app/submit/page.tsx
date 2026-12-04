import Link from "next/link";
import { PageHead } from "@/components/ExitsView";
import { SubmitForm } from "@/components/SubmitForm";
import { getDb } from "@/lib/db";
import { latestProfile } from "@/lib/profile";
import { cityOptions, schoolById, trackOptions } from "@/lib/queries";
import { currentUserId } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add your path", description: "Share what you tried for and how it went. Anonymous, under 3 minutes, and it unlocks full breakdowns for 30 days." };

const PROMISES: [string, string][] = [
  ["Never shown on its own.", "Your path only counts inside groups of five or more verified people, shown as ranges."],
  ["Small firms blend in.", "If fewer than 15 people from your firm or group have added a path, yours counts toward its category instead."],
  ["Yours to delete.", "One click on your account page removes everything, and the numbers are recalculated right away."],
];

export default async function SubmitPage({ searchParams }: { searchParams: Promise<{ school?: string; ref?: string }> }) {
  const sp = await searchParams;
  const db = await getDb();
  const tracks = await trackOptions(db);
  const school = sp.school && /^\d+$/.test(sp.school) ? await schoolById(db, Number(sp.school)) : null;
  const userId = await currentUserId();
  const hasPath = userId ? Boolean(await latestProfile(db, userId)) : false;
  return (
    <div>
      <PageHead title="Add your path">
        <p className="standfirst mt-4">Five short steps, about three minutes, anonymous. Partial is fine: add what you can now and more later. It unlocks every full table for 30 days and helps the next person find their Plan B.</p>
      </PageHead>
      {hasPath ? (
        <p className="lock mt-8 max-w-2xl">
          You already have a path on Aheadways. To add a new job, attempt or offer, <Link href="/account/path" className="font-semibold text-accent-ink underline">add to your path</Link> instead, so it stays one record.
        </p>
      ) : null}
      <div className="mt-10 grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,42rem)_19rem]">
        <SubmitForm
          tracks={tracks.map((t) => ({ id: t.id, name: t.name, slug: t.slug }))}
          initialSchool={school ? { id: school.id, label: school.name } : null}
          referral={sp.ref ? sp.ref.slice(0, 60) : null}
          cities={await cityOptions(db)}
        />
        <aside>
          <h2 className="border-t-2 border-ink pt-3 font-sans text-base font-semibold">What happens to it</h2>
          <dl className="mt-1">
            {PROMISES.map(([t, d]) => (
              <div key={t} className="border-b border-rule py-3">
                <dt className="font-semibold">{t}</dt>
                <dd className="mt-0.5 text-ink-2">{d}</dd>
              </div>
            ))}
          </dl>
          <p className="note mt-3">
            <Link href="/privacy">All the privacy rules</Link>
          </p>
        </aside>
      </div>
    </div>
  );
}
