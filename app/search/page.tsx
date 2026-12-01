// No-JavaScript fallback for the landing search.
import Link from "next/link";
import { getDb } from "@/lib/db";
import { search } from "@/lib/search";

export const dynamic = "force-dynamic";
export const metadata = { title: "Search", robots: { index: false } };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").slice(0, 80);
  const hits = q ? await search(await getDb(), q, undefined, 20) : [];
  return (
    <div>
      <h1 className="text-3xl font-semibold">Results for “{q}”</h1>
      {hits.length === 0 ? <p className="mt-4 text-muted">No matches. Try a firm (e.g. Lazard), a school, or a goal (e.g. Private Equity).</p> : null}
      <ul className="mt-4 divide-y divide-rule/70 rounded-lg border border-rule bg-card">
        {hits.map((h) => (
          <li key={`${h.kind}-${h.id}`}>
            <Link href={h.href} className="block px-4 py-3 hover:bg-accent-soft">
              <span className="font-medium">{h.label}</span> <span className="text-xs text-muted">{h.sub}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
