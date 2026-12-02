// Search results, and the no-JavaScript fallback for the home search.
import Link from "next/link";
import { PageHead } from "@/components/ExitsView";
import { SearchBox } from "@/components/SearchBox";
import { getDb } from "@/lib/db";
import { search } from "@/lib/search";

export const dynamic = "force-dynamic";
export const metadata = { title: "Search", robots: { index: false } };

const KIND_LABEL: Record<string, string> = { org: "Firm", group: "Group", school: "School", track: "Plan B", role: "Role" };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").slice(0, 80);
  const hits = q ? await search(await getDb(), q, undefined, 30) : [];
  return (
    <div className="max-w-3xl">
      <PageHead title={q ? `Results for “${q}”` : "Search the directory"} />
      <div className="mt-8">
        <SearchBox />
      </div>
      {q && hits.length === 0 ? <p className="empty mt-8">No matches. Try a firm (Lazard), a school (Ohio State) or a role (Private Equity Associate).</p> : null}
      {hits.length > 0 ? (
        <ul className="mt-8 border-t border-ink">
          {hits.map((h) => (
            <li key={`${h.kind}-${h.id}`} className="border-b border-rule">
              <Link href={h.href} className="flex min-h-12 items-baseline justify-between gap-4 py-3 no-underline hover:text-accent-ink">
                <span className="font-medium hover:underline">{h.label}</span>
                <span className="shrink-0 text-sm text-ink-2">
                  {KIND_LABEL[h.kind] ?? h.kind}
                  {h.sub && h.kind !== "track" && h.kind !== "role" ? `, ${h.sub}` : ""}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
