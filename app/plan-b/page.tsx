import Link from "next/link";
import { PageHead } from "@/components/ExitsView";
import { getDb } from "@/lib/db";
import { planBTracks, trackOptions } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata = { title: "Plan B: where people went when Plan A didn't work out" };

export default async function PlanBIndex() {
  const db = await getDb();
  const [published, all] = await Promise.all([planBTracks(db), trackOptions(db)]);
  const publishedSlugs = new Set(published.map((t) => t.slug));
  const waiting = all.filter((t) => !publishedSlugs.has(t.slug));
  return (
    <div>
      <PageHead title="Didn't get it? See where people went next.">
        <p className="standfirst mt-4">
          People who recruited for a track, got no offer, and moved on. Each page appears once five verified people have shared a no-offer outcome for that track.
        </p>
      </PageHead>

      <div className="mt-12 grid gap-x-14 gap-y-12 lg:grid-cols-2">
        <section>
          <h2 className="section-head">Published</h2>
          {published.length === 0 ? (
            <p className="empty mt-4">No track has five verified no-offer paths yet.</p>
          ) : (
            <ul className="mt-2">
              {published.map((t) => (
                <li key={t.slug} className="border-b border-rule">
                  <Link href={`/plan-b/${t.slug}`} className="flex min-h-12 items-center font-serif text-xl font-semibold no-underline hover:text-accent-ink hover:underline">
                    Didn&apos;t get {t.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        {waiting.length > 0 ? (
          <section>
            <h2 className="section-head">Still collecting paths</h2>
            <ul className="mt-2 columns-1 sm:columns-2">
              {waiting.map((t) => (
                <li key={t.slug} className="break-inside-avoid border-b border-rule py-2.5 text-ink-2">
                  {t.name}
                </li>
              ))}
            </ul>
            <p className="mt-4">
              <Link href="/submit" className="font-semibold text-accent-ink underline">
                Add your path
              </Link>{" "}
              if you recruited for one of these.
            </p>
          </section>
        ) : null}
      </div>
    </div>
  );
}
