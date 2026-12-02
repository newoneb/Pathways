import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ExitsBody, RolledUp } from "@/components/ExitsView";
import { getDb } from "@/lib/db";
import { countEvent } from "@/lib/events";
import { getExits } from "@/lib/queries";
import { hasFullAccess } from "@/lib/session";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ org: string; group: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { org, group } = await params;
  const view = await getExits(await getDb(), org, group);
  if (view.status === "not_found") return { title: "Not found" };
  return {
    title: `Exits from ${view.orgName} ${view.groupName ?? ""}: where people go next`,
    description: `Where people went after ${view.orgName} ${view.groupName ?? ""}. Aggregates of verified paths only.`,
  };
}

export default async function GroupExitsPage({ params }: Props) {
  const { org, group } = await params;
  const db = await getDb();
  const view = await getExits(db, org, group);
  if (view.status === "not_found") notFound();
  if (view.status === "rolled_up") return <RolledUp orgName={view.orgName} orgTypeLabel={view.orgTypeLabel} groupName={view.groupName} dateline={view.dateline} />;
  const full = await hasFullAccess();
  if (!full) await countEvent(db, "wall_view");
  return <ExitsBody view={view} full={full} census={null} />;
}
