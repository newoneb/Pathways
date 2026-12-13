import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DecisionPrompt } from "@/components/DecisionPrompt";
import { Distribution } from "@/components/Distribution";
import { FieldBreakdownTable, FieldDrill, PeopleFilterForm, RoutesBack } from "@/components/FieldBreakdown";
import { PageHead } from "@/components/ExitsView";
import { getDb } from "@/lib/db";
import { countEvent } from "@/lib/events";
import { exploreHref, explorePlanB, isFiltered } from "@/lib/explore";
import { getPlanB } from "@/lib/queries";
import { hasFullAccess } from "@/lib/session";
import { GPA_BANDS, GPA_LABELS, TIER_LABELS } from "@/lib/taxonomy";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ track: string }>; searchParams: Promise<Record<string, string | undefined>> };

const parseTier = (v?: string) => (v && /^[0-4]$/.test(v) ? Number(v) : null);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const view = await getPlanB(await getDb(), (await params).track);
  if (view.status === "not_found") return { title: "Not found" };
  const name = view.track.name;
  return {
    title: `Didn't get ${name}? Where people with your profile went next`,
    description: `Plan B paths of people who recruited for ${name} and got no offer: where they went next, filterable by school tier and GPA band.`,
    alternates: { canonical: `/plan-b/${view.track.slug}` },
  };
}

export default async function PlanBPage({ params, searchParams }: Props) {
  const sp = await searchParams;
  const db = await getDb();
  const view = await getPlanB(db, (await params).track, { tier: parseTier(sp.tier), gpa: sp.gpa ?? null });
  if (view.status === "not_found") notFound();
  const full = await hasFullAccess();
  if (!full) await countEvent(db, "wall_view");
  const ex = await explorePlanB(db, view.track.id, sp);
  const path = `/plan-b/${view.track.slug}`;
  const fieldHref = full ? (k: string) => exploreHref(path, ex.filter, k) : undefined;
  return (
    <article>
      <PageHead title={`Didn't get ${view.track.name}? Here's where people went next.`} dateline={["Plan B", "People who recruited, got no offer, and moved on"]} />

      <PeopleFilterForm
        filter={ex.filter}
        majors={ex.majors}
        aims={ex.aims.filter((a) => a.value !== String(view.track.id))}
        clearHref={path}
        note={ex.filter.major || ex.filter.aim ? "Major and goal filters apply to the field tables; the outcome and role tables use school tier and GPA." : undefined}
      />

      <div className="mt-10 grid gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0 space-y-12">
          <section>
            <h2 className="section-head">Where people with no offer went next</h2>
            <p className="note mt-1">By field, with the employers and roles inside each.</p>
            <div className="mt-4">
              <FieldBreakdownTable
                data={ex.fields}
                limit={full ? undefined : 3}
                caption={`Fields people moved into after no offer in ${view.track.name}`}
                fieldHref={fieldHref}
                goalLabel={ex.goalFamily ? view.track.name : undefined}
              />
            </div>
            {ex.drill && full ? (
              <FieldDrill drill={ex.drill} backHref={exploreHref(path, ex.filter)} context={`after no offer in ${view.track.name}`} goalLabel={ex.goalFamily ? view.track.name : undefined} />
            ) : null}
          </section>
          {ex.goalFamily && full ? (
            <section>
              <h2 className="section-head">Which first jobs led back to {view.track.name}</h2>
              <p className="note mt-1">The same fields, ranked by how often people in them later got into {view.track.name}.</p>
              <div className="mt-4">
                <RoutesBack data={ex.fields} goalLabel={view.track.name} fieldHref={fieldHref} />
              </div>
            </section>
          ) : null}
          <section>
            <h2 className="section-head">Every next role</h2>
            <div className="mt-4">
              <Distribution dist={view.noOffer} limit={full ? undefined : 3} caption={`Next roles after no offer in ${view.track.name}`} />
            </div>
          </section>
          <section>
            <h2 className="section-head">How recruiting for {view.track.name} went</h2>
            <div className="mt-4">
              <Distribution dist={view.outcomes} head="Outcome" otherLabel="Other outcomes, combined" caption={`Recruiting outcomes for ${view.track.name}`} />
            </div>
          </section>
        </div>
        <aside className="space-y-4">
          <h3 className="border-t-2 border-ink pt-3 text-base">Also on Aheadways</h3>
          <p>
            <Link href={`/how-to-become/${view.track.slug}`} className="font-semibold text-accent-ink underline">
              Every route people took into {view.track.name}
            </Link>
          </p>
          <p className="note">
            School tiers group schools by admission rate so that similar students are compared. They are never shown as a ranking.
          </p>
        </aside>
      </div>
      <p className="mt-10">
        <Link href={`/reports/all/${view.track.slug}`} className="font-semibold text-accent-ink underline">
          Get this as a shareable report card, or see it for your school
        </Link>
      </p>
      <DecisionPrompt page={`plan-b:${view.track.slug}`} />
    </article>
  );
}
