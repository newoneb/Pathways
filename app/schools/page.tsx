// Campus Recruiting Census index: find your school, see which campuses are best covered.
import Link from "next/link";
import { BAND_TEXT, Ref } from "@/components/Distribution";
import { PageHead } from "@/components/ExitsView";
import { Jump } from "@/components/Jump";
import { getDb } from "@/lib/db";
import { schoolLeaderboard } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Campus recruiting census: where each school's students end up",
  description: "School-by-school recruiting outcomes: what students go for, how it goes, first employers and Plan B paths. Privacy-protected and built from shared paths.",
};

export default async function SchoolsPage() {
  const board = await schoolLeaderboard(await getDb(), 25);
  return (
    <div>
      <PageHead title="Campus recruiting census">
        <p className="standfirst mt-4">Every school gets a page: what students go for, how recruiting goes, where they start, and where they go when the first plan doesn&apos;t work. A page fills in as students add their paths.</p>
      </PageHead>
      <div className="mt-10 grid gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <section className="min-w-0">
          <h2 className="section-head">Best-mapped schools</h2>
          {board.length ? (
            <table className="league mt-4">
              <caption className="sr-only">Schools by verified paths</caption>
              <thead>
                <tr>
                  <th scope="col" className="rank">
                    <span className="sr-only">Rank</span>
                  </th>
                  <th scope="col">School</th>
                  <th scope="col" className="num">
                    Verified paths
                  </th>
                </tr>
              </thead>
              <tbody>
                {board.map((b) => (
                  <tr key={b.slug}>
                    <td className="rank tabular text-sm">{b.rank}</td>
                    <td>
                      <Link href={`/schools/${b.slug}`} className="font-medium underline-offset-2 hover:underline">
                        {b.name}
                      </Link>
                    </td>
                    <td className="num text-sm text-ink-2">{b.paths.status === "ok" ? BAND_TEXT[b.paths.band].replace(" people", "") : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="empty mt-4">No school has five verified paths yet. Be the first from yours.</p>
          )}
          <p className="note mt-3">
            Ranges of verified paths
            <Ref n={1} />. Schools appear once five verified people have added theirs.
          </p>
        </section>
        <aside className="space-y-6">
          <div className="border-t-2 border-ink pt-4">
            <Jump kinds="school" label="Find your school" placeholder="Start typing your school" />
          </div>
          <p className="text-ink-2">Run a club or class group chat? Open your school&apos;s page for an invite link that counts toward its census.</p>
        </aside>
      </div>
    </div>
  );
}
