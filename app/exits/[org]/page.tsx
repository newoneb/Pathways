import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Distribution } from "@/components/Distribution";
import { ExitsBody, RolledUp } from "@/components/ExitsView";
import { FieldBreakdownTable, FieldDrill, PeopleFilterForm } from "@/components/FieldBreakdown";
import { j2jDestinations } from "@/lib/census";
import { getDb } from "@/lib/db";
import { countEvent } from "@/lib/events";
import { exploreAfterOrg, exploreAfterType, exploreHref } from "@/lib/explore";
import { getExits, getTypeExits, orgNaics2 } from "@/lib/queries";
import { hasFullAccess } from "@/lib/session";
import { naicsLabel } from "@/lib/taxonomy";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ org: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const view = await getExits(await getDb(), (await params).org);
  if (view.status === "not_found") return { title: "Not found" };
  return {
    title: `Exits from ${view.orgName}: where people go next`,
    description: `Where people actually went after ${view.orgName}: the fields, employers and roles, how long they stayed and whether they liked it. Aggregates of verified paths only.`,
    alternates: { canonical: `/exits/${view.status === "ok" ? view.orgSlug : (await params).org}` }, // filtered views (?major=…) are the same page
  };
}

export default async function OrgExitsPage({ params, searchParams }: Props) {
  const slug = (await params).org;
  const sp = await searchParams;
  const db = await getDb();
  const view = await getExits(db, slug);
  if (view.status === "not_found") notFound();
  const full = await hasFullAccess();
  if (!full) await countEvent(db, "wall_view");

  if (view.status === "rolled_up") {
    const category = await getTypeExits(db, view.orgType);
    const ex = await exploreAfterType(db, view.orgType, sp);
    const path = `/exits/${slug}`;
    return (
      <>
        <RolledUp orgName={view.orgName} orgTypeLabel={view.orgTypeLabel} dateline={view.dateline} />
        {category ? (
          <section className="mt-12 max-w-3xl">
            <h2 className="section-head">Where people go after any {view.orgTypeLabel.toLowerCase()}</h2>
            <PeopleFilterForm filter={ex.filter} majors={ex.majors} aims={ex.aims} clearHref={path} />
            <div className="mt-4">
              <FieldBreakdownTable
                data={ex.fields}
                limit={full ? undefined : 3}
                caption={`Fields people moved into after any ${view.orgTypeLabel.toLowerCase()}`}
                fieldHref={full ? (k) => exploreHref(path, ex.filter, k) : undefined}
              />
            </div>
            {ex.drill && full ? <FieldDrill drill={ex.drill} backHref={exploreHref(path, ex.filter)} context={`after any ${view.orgTypeLabel.toLowerCase()}`} /> : null}
            <h3 className="mt-10 text-base">Every next role</h3>
            <div className="mt-3">
              <Distribution dist={category.destinations} limit={full ? undefined : 3} caption={`Next roles after any ${view.orgTypeLabel.toLowerCase()}`} />
            </div>
          </section>
        ) : null}
      </>
    );
  }

  const naics = await orgNaics2(db, slug);
  const j2j = naics ? await j2jDestinations(db, naics) : null;
  const explore = await exploreAfterOrg(db, view.orgId, null, sp);
  return <ExitsBody view={view} full={full} census={j2j ? { ...j2j, sector: naicsLabel(naics!) } : null} explore={explore} path={`/exits/${slug}`} />;
}
