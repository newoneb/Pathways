import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Distribution } from "@/components/Distribution";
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
    description: `Real Plan B paths of people who recruited for ${name} and got no offer: where they went next, filterable by school tier and GPA band.`,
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
  return (
    <article>
      <p className="text-sm uppercase tracking-wide text-muted">Plan B</p>
      <h1 className="mt-1 text-3xl font-semibold sm:text-4xl">Didn&apos;t get {view.track.name}? Here&apos;s where people went next.</h1>

      <form method="get" className="mt-5 flex flex-wrap items-end gap-3 text-sm">
        <label>
          <span className="block text-muted">School tier</span>
          <select name="tier" defaultValue={view.tier ?? ""} className="mt-1 rounded-md border border-rule bg-card px-2 py-1.5">
            <option value="">All schools</option>
            {[1, 2, 3, 4].map((t) => (
              <option key={t} value={t}>{TIER_LABELS[t]}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="block text-muted">GPA band</span>
          <select name="gpa" defaultValue={view.gpa ?? ""} className="mt-1 rounded-md border border-rule bg-card px-2 py-1.5">
            <option value="">All GPAs</option>
            {GPA_BANDS.map((g) => (
              <option key={g} value={g}>{GPA_LABELS[g]}</option>
            ))}
          </select>
        </label>
        <button className="rounded-md bg-ink px-3 py-1.5 font-medium text-white">Filter</button>
        {view.tier !== null || view.gpa ? <Link href={`/plan-b/${view.track.slug}`} className="text-muted underline">Clear</Link> : null}
      </form>

      <section className="mt-8">
        <h2 className="text-2xl font-semibold">Where people with no offer went next</h2>
        <div className="mt-3">
          <Distribution dist={view.noOffer} limit={full ? undefined : 3} tone="warm" />
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold">How recruiting for {view.track.name} went</h2>
        <div className="mt-3">
          <Distribution dist={view.outcomes} />
        </div>
      </section>

      <p className="mt-10 text-sm">
        <Link href={`/how-to-become/${view.track.slug}`} className="font-medium text-accent underline">
          See every route people took into {view.track.name} →
        </Link>
      </p>
    </article>
  );
}
