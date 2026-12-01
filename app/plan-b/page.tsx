import Link from "next/link";
import { getDb } from "@/lib/db";
import { planBTracks } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata = { title: "Plan B: where people went when Plan A didn't work out" };

export default async function PlanBIndex() {
  const tracks = await planBTracks(await getDb());
  return (
    <div>
      <h1 className="text-4xl font-semibold">Didn&apos;t get it?</h1>
      <p className="mt-2 text-muted">Where people went after recruiting for a track and getting no offer. Real paths, not advice.</p>
      {tracks.length === 0 ? (
        <p className="mt-6 text-sm text-muted">Not enough data yet. Plan B pages appear once at least 5 verified people have shared a no-offer outcome for a track.</p>
      ) : (
        <ul className="mt-6 divide-y divide-rule/70 rounded-lg border border-rule bg-card">
          {tracks.map((t) => (
            <li key={t.slug}>
              <Link href={`/plan-b/${t.slug}`} className="block px-4 py-3 font-medium hover:bg-accent-soft">
                Didn&apos;t get {t.name}? →
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
