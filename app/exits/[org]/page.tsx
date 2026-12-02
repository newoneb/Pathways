import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Distribution } from "@/components/Distribution";
import { ExitsBody, RolledUp } from "@/components/ExitsView";
import { j2jDestinations } from "@/lib/census";
import { getDb } from "@/lib/db";
import { countEvent } from "@/lib/events";
import { getExits, getTypeExits, orgNaics2 } from "@/lib/queries";
import { hasFullAccess } from "@/lib/session";
import { naicsLabel } from "@/lib/taxonomy";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ org: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const view = await getExits(await getDb(), (await params).org);
  if (view.status === "not_found") return { title: "Not found" };
  return {
    title: `Exits from ${view.orgName}: where people go next`,
    description: `Where people actually went after ${view.orgName}: next roles, time before moving on, and how many doors it opens. Aggregates of verified paths only.`,
  };
}

export default async function OrgExitsPage({ params }: Props) {
  const slug = (await params).org;
  const db = await getDb();
  const view = await getExits(db, slug);
  if (view.status === "not_found") notFound();
  const full = await hasFullAccess();
  if (!full) await countEvent(db, "wall_view");

  if (view.status === "rolled_up") {
    const category = await getTypeExits(db, view.orgType);
    return (
      <>
        <RolledUp orgName={view.orgName} orgTypeLabel={view.orgTypeLabel} dateline={view.dateline} />
        {category ? (
          <section className="mt-12 max-w-3xl">
            <h2 className="section-head">Where people go after any {view.orgTypeLabel.toLowerCase()}</h2>
            <div className="mt-4">
              <Distribution dist={category.destinations} limit={full ? undefined : 3} caption={`Next roles after any ${view.orgTypeLabel.toLowerCase()}`} />
            </div>
          </section>
        ) : null}
      </>
    );
  }

  const naics = await orgNaics2(db, slug);
  const j2j = naics ? await j2jDestinations(db, naics) : null;
  return <ExitsBody view={view} full={full} census={j2j ? { ...j2j, sector: naicsLabel(naics!) } : null} />;
}
