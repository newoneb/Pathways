import Link from "next/link";
import { PageHead } from "@/components/ExitsView";
import { getDb } from "@/lib/db";
import { howToBecomeTargets } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata = { title: "How to become… the routes people actually took" };

export default async function HowToBecomeIndex() {
  const targets = await howToBecomeTargets(await getDb());
  return (
    <div>
      <PageHead title="How people actually got there">
        <p className="standfirst mt-4">Pick a role. You&apos;ll see the routes real people took into it, each one taken by at least five verified people.</p>
      </PageHead>
      <section className="mt-12">
        <h2 className="section-head">Roles with published routes</h2>
        {targets.length === 0 ? (
          <p className="empty mt-4">Not enough data yet.</p>
        ) : (
          <ul className="mt-2 columns-1 gap-x-10 sm:columns-2 lg:columns-3">
            {targets.map((t) => (
              <li key={t.slug} className="break-inside-avoid border-b border-rule">
                <Link href={`/how-to-become/${t.slug}`} className="flex min-h-12 items-center no-underline hover:text-accent-ink hover:underline">
                  {t.name}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
