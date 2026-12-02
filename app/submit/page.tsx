import Link from "next/link";
import { PageHead } from "@/components/ExitsView";
import { SubmitForm } from "@/components/SubmitForm";
import { getDb } from "@/lib/db";
import { schoolById, trackOptions } from "@/lib/queries";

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
  return (
    <div>
      <PageHead title="Add your path">
        <p className="standfirst mt-4">Five short steps, about three minutes, anonymous. It unlocks every full table for 30 days and helps the next person find their Plan B.</p>
      </PageHead>
      <div className="mt-10 grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,42rem)_19rem]">
        <SubmitForm
          tracks={tracks.map((t) => ({ id: t.id, name: t.name }))}
          initialSchool={school ? { id: school.id, label: school.name } : null}
          referral={sp.ref ? sp.ref.slice(0, 60) : null}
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
