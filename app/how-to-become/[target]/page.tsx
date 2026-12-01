import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suppressed } from "@/components/Distribution";
import { getDb } from "@/lib/db";
import { getHowToBecome, type RouteView } from "@/lib/queries";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ target: string }> };

const BAND = (b: string) => `${b.replace("-", "–")} people`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const view = await getHowToBecome(await getDb(), (await params).target);
  if (view.status === "not_found") return { title: "Not found" };
  return {
    title: `How to become ${view.targetName}: the routes people actually took`,
    description: `The most common real routes into ${view.targetName}, how long they took, and unusual-but-real paths. Each route taken by 5+ verified people.`,
  };
}

function Route({ r }: { r: RouteView }) {
  return (
    <li className="rounded-lg border border-rule bg-card p-4">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        {r.steps.map((s, i) => (
          <li key={i} className="flex items-center gap-2">
            {i > 0 ? <span aria-hidden className="text-muted">→</span> : null}
            <span className={i === r.steps.length - 1 ? "font-semibold" : ""}>{s.label}</span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-xs text-muted">
        {BAND(r.band)}
        {r.medianYears !== null ? ` · median ${r.medianYears} ${r.medianYears === 1 ? "year" : "years"} from first to last step` : ""}
      </p>
    </li>
  );
}

export default async function HowToBecomePage({ params }: Props) {
  const view = await getHowToBecome(await getDb(), (await params).target);
  if (view.status === "not_found") notFound();
  return (
    <article>
      <p className="text-sm uppercase tracking-wide text-muted">Reverse paths</p>
      <h1 className="mt-1 text-3xl font-semibold sm:text-4xl">How people actually became {view.targetName}</h1>
      <p className="mt-2 text-sm text-muted">Routes are ranked by how many verified people took the whole route, not by a model. Each shown route was taken by at least 5.</p>
      {view.suppressed ? (
        <div className="mt-6">
          <Suppressed message="Not enough data yet: no route into this role has 5 verified people. Add your path to help unlock this." />
        </div>
      ) : (
        <>
          <h2 className="mt-8 text-2xl font-semibold">Most common routes</h2>
          <ul className="mt-3 space-y-3">
            {view.top.map((r, i) => (
              <Route key={i} r={r} />
            ))}
          </ul>
          {view.unusual.length > 0 ? (
            <>
              <h2 className="mt-10 text-2xl font-semibold">Unusual but real</h2>
              <p className="mt-1 text-sm text-muted">Less likely routes that at least 5 verified people still took.</p>
              <ul className="mt-3 space-y-3">
                {view.unusual.map((r, i) => (
                  <Route key={i} r={r} />
                ))}
              </ul>
            </>
          ) : null}
        </>
      )}
    </article>
  );
}
