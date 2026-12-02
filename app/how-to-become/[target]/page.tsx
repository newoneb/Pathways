import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BAND_TEXT, Ref, Suppressed } from "@/components/Distribution";
import { PageHead } from "@/components/ExitsView";
import { getDb } from "@/lib/db";
import { getHowToBecome, type RouteView } from "@/lib/queries";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ target: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const view = await getHowToBecome(await getDb(), (await params).target);
  if (view.status === "not_found") return { title: "Not found" };
  return {
    title: `How to become ${view.targetName}: the routes people actually took`,
    description: `The most common real routes into ${view.targetName}, how long they took, and unusual-but-real paths. Each route taken by 5+ verified people.`,
  };
}

function Route({ r, rank }: { r: RouteView; rank: number }) {
  return (
    <li className="border-t border-ink pt-3">
      <div className="flex items-baseline justify-between gap-3 text-sm text-ink-2">
        <span className="tabular font-semibold text-ink">Route {rank}</span>
        <span className="tabular text-right">
          {BAND_TEXT[r.band]}
          {r.medianYears !== null ? `, median ${r.medianYears} ${r.medianYears === 1 ? "year" : "years"}` : ""}
        </span>
      </div>
      <ol className="route mt-4">
        {r.steps.map((s, i) => {
          const [role, ...where] = s.label.split(" · ");
          return (
            <li key={i}>
              {role}
              {where.length ? <span className="block text-sm font-normal text-ink-2">{where.join(" · ")}</span> : null}
            </li>
          );
        })}
      </ol>
    </li>
  );
}

export default async function HowToBecomePage({ params }: Props) {
  const view = await getHowToBecome(await getDb(), (await params).target);
  if (view.status === "not_found") notFound();
  return (
    <article>
      <PageHead title={`How people actually became ${view.targetName}`}>
        <p className="standfirst mt-4">
          Routes are ranked by how many verified people took the whole route, start to finish. Each one shown was taken by at least five
          <Ref n={1} />.
        </p>
      </PageHead>
      {view.suppressed ? (
        <div className="mt-10 max-w-2xl">
          <Suppressed message="Not enough data yet: no route into this role has 5 verified people. Add your path to help unlock this." />
        </div>
      ) : (
        <>
          <section className="mt-12">
            <h2 className="section-head">Most common routes</h2>
            <ol className="mt-6 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {view.top.map((r, i) => (
                <Route key={i} r={r} rank={i + 1} />
              ))}
            </ol>
          </section>
          {view.unusual.length > 0 ? (
            <section className="mt-14">
              <h2 className="section-head">Unusual but real</h2>
              <p className="mt-2 text-ink-2">Less common routes that at least five verified people still took.</p>
              <ol className="mt-6 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
                {view.unusual.map((r, i) => (
                  <Route key={i} r={r} rank={view.top.length + i + 1} />
                ))}
              </ol>
            </section>
          ) : null}
        </>
      )}
      <p className="mt-14">
        <Link href="/how-to-become" className="font-semibold text-accent-ink underline">
          All roles with published routes
        </Link>
      </p>
    </article>
  );
}
