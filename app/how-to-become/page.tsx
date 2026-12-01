import Link from "next/link";
import { getDb } from "@/lib/db";
import { howToBecomeTargets } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata = { title: "How to become… the routes people actually took" };

export default async function HowToBecomeIndex() {
  const targets = await howToBecomeTargets(await getDb());
  return (
    <div>
      <h1 className="text-4xl font-semibold">How people actually got there</h1>
      <p className="mt-2 text-muted">Pick an end state. We show the routes real people took, each one taken by at least 5 verified people.</p>
      <ul className="mt-6 grid gap-2 sm:grid-cols-2">
        {targets.map((t) => (
          <li key={t.slug}>
            <Link href={`/how-to-become/${t.slug}`} className="block rounded-lg border border-rule bg-card px-4 py-3 font-medium hover:border-accent">
              {t.name}
            </Link>
          </li>
        ))}
      </ul>
      {targets.length === 0 ? <p className="mt-6 text-sm text-muted">Not enough data yet.</p> : null}
    </div>
  );
}
