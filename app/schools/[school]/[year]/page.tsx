// A graduating class's recruiting census (brief §7). Same rules: nothing under five verified people.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CampusView } from "@/components/CampusView";
import { PageHead } from "@/components/ExitsView";
import { campusReport } from "@/lib/campus";
import { loadCohort } from "@/lib/cohort";
import { aimOptions, fieldParam, majorOptions, parseFilter } from "@/lib/explore";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/env";
import { getSchool } from "@/lib/queries";
import { hasFullAccess } from "@/lib/session";
import { withVia } from "@/lib/via";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ school: string; year: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { school, year } = await params;
  const view = await getSchool(await getDb(), school);
  if (view.status === "not_found" || !/^\d{4}$/.test(year)) return { title: "Not found" };
  return { title: `${view.school.name}, class of ${year}: recruiting census`, description: `Where the ${view.school.name} class of ${year} went for, and where they ended up.` };
}

export default async function ClassPage({ params, searchParams }: Props) {
  const { school, year } = await params;
  if (!/^\d{4}$/.test(year)) notFound();
  const classYear = Number(year);
  if (classYear < 1960 || classYear > new Date().getFullYear() + 6) notFound();
  const db = await getDb();
  const view = await getSchool(db, school);
  if (view.status === "not_found") notFound();
  const s = view.school;
  const sp = await searchParams;
  const cohort = await loadCohort(db);
  const filter = { ...parseFilter(sp), tier: null }; // one school: tier doesn't vary
  const report = campusReport(cohort, s.id, classYear, new Date(), { filter, field: fieldParam(sp) });
  const here = cohort.people.filter((p) => p.schoolId === s.id && p.gradYear === classYear);
  const majors = majorOptions(here);
  const aims = aimOptions(cohort, here);
  const invite = withVia(`${siteUrl()}/submit?ref=${encodeURIComponent(`school:${s.slug}:${classYear}`)}&school=${s.id}`, "school");
  return (
    <article>
      <PageHead title={`${s.name}, class of ${classYear}`} dateline={["Class census"]}>
        <p className="standfirst mt-4">What this class went for and where it landed. Share it with your class group chat: every path added fills in more of the page.</p>
      </PageHead>
      <CampusView report={report} schoolName={s.name} schoolSlug={s.slug} classYear={classYear} invite={invite} full={await hasFullAccess()} pseo={null} explore={{ filter, majors, aims, path: `/schools/${s.slug}/${classYear}` }} />
    </article>
  );
}
