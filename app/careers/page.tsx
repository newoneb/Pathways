// Every career path, by industry (D-066): the point of Aheadways is that finance is one corner of a big map.
import Link from "next/link";
import { PageHead } from "@/components/ExitsView";
import { SECTOR_BLURBS, careerDirectory } from "@/lib/careers";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Career paths: real estate, medicine, law, consulting, economics, tech and more",
  description: "Every career path on Aheadways by industry, with internships open now and where people like you ended up.",
};

export default async function CareersPage() {
  const sectors = await careerDirectory(await getDb());
  const total = sectors.reduce((s, x) => s + x.paths.length, 0);
  return (
    <div>
      <PageHead title="Career paths">
        <p className="standfirst mt-4">
          {total} paths across {sectors.length} industries. Banking and private equity are two of them. For each, see who&apos;s hiring interns now and where people with your background
          ended up.
        </p>
      </PageHead>
      <nav aria-label="Industries" className="mt-8 flex flex-wrap gap-1.5">
        {sectors.map((s) => (
          <a key={s.id} href={`#${s.id}`} className="seg !py-1 text-sm no-underline">
            {s.name}
          </a>
        ))}
      </nav>
      <div className="mt-10 grid gap-x-12 gap-y-12 md:grid-cols-2">
        {sectors.map((s) => (
          <section key={s.id} id={s.id} className="scroll-mt-24 border-t-2 border-ink pt-3" aria-labelledby={`h-${s.id}`}>
            <h2 id={`h-${s.id}`} className="text-2xl">{s.name}</h2>
            <p className="mt-1 text-ink-2">{SECTOR_BLURBS[s.id]}</p>
            <ul className="mt-3">
              {s.paths.map((p) => (
                <li key={p.slug} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-rule py-1.5">
                  <Link href={`/twins?track=${p.id}`} className="font-medium no-underline hover:text-accent-ink hover:underline">
                    {p.name}
                  </Link>
                  <span className="flex gap-3 text-sm">
                    {p.open > 0 && p.boardField ? (
                      <Link href={`/live?field=${p.boardField}`} className="text-accent-ink underline">
                        {p.open.toLocaleString("en-US")} open {p.open === 1 ? "internship" : "internships"}
                      </Link>
                    ) : null}
                    <Link href={`/plan-b/${p.slug}`} className="text-ink-2 underline">If it doesn&apos;t work out</Link>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
