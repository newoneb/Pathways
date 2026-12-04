import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DecisionPrompt } from "@/components/DecisionPrompt";
import { Distribution } from "@/components/Distribution";
import { PageHead } from "@/components/ExitsView";
import { getDb } from "@/lib/db";
import { countEvent } from "@/lib/events";
import { getPlanB } from "@/lib/queries";
import { hasFullAccess } from "@/lib/session";
import { GPA_BANDS, GPA_LABELS, TIER_LABELS } from "@/lib/taxonomy";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ track: string }>; searchParams: Promise<{ tier?: string; gpa?: string }> };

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
  const filtered = view.tier !== null || Boolean(view.gpa);
  return (
    <article>
      <PageHead title={`Didn't get ${view.track.name}? Here's where people went next.`} dateline={["Plan B", "People who recruited, got no offer, and moved on"]} />

      <form method="get" className="mt-8 flex flex-wrap items-end gap-3 border-y border-rule py-4">
        <label className="min-w-44 flex-1 sm:flex-none">
          <span className="label">School tier</span>
          <select name="tier" defaultValue={view.tier ?? ""} className="field">
            <option value="">All schools</option>
            {[1, 2, 3, 4].map((t) => (
              <option key={t} value={t}>
                {TIER_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-44 flex-1 sm:flex-none">
          <span className="label">GPA band</span>
          <select name="gpa" defaultValue={view.gpa ?? ""} className="field">
            <option value="">All GPAs</option>
            {GPA_BANDS.map((g) => (
              <option key={g} value={g}>
                {GPA_LABELS[g]}
              </option>
            ))}
          </select>
        </label>
        <button className="btn">Filter</button>
        {filtered ? (
          <Link href={`/plan-b/${view.track.slug}`} className="btn-quiet text-ink-2">
            Clear filters
          </Link>
        ) : null}
      </form>

      <div className="mt-10 grid gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0 space-y-12">
          <section>
            <h2 className="section-head">Where people with no offer went next</h2>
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
