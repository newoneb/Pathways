// Campus Recruiting Census for one school (brief §7, spec F7).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CampusView } from "@/components/CampusView";
import { DecisionPrompt } from "@/components/DecisionPrompt";
import { PageHead } from "@/components/ExitsView";
import { campusReport } from "@/lib/campus";
import { pseoIndustriesForSchool } from "@/lib/census";
import { loadCohort } from "@/lib/cohort";
import { aimOptions, fieldParam, majorOptions, parseFilter } from "@/lib/explore";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/env";
import { getSchool } from "@/lib/queries";
import { hasFullAccess } from "@/lib/session";
import { countryName } from "@/lib/taxonomy";
import { withVia } from "@/lib/via";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ school: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const view = await getSchool(await getDb(), (await params).school);
  if (view.status === "not_found") return { title: "Not found" };
  const name = view.school.name;
  return {
    title: `${name} recruiting census: where students actually end up`,
    description: `What ${name} students go for, how recruiting goes, first employers, Plan B paths and starting pay, from privacy-protected paths shared by students and alumni.`,
  };
}

function schoolPlace(s: { city: string | null; state: string | null; country: string }) {
  return [s.city, s.country === "US" ? s.state : s.state ? `${s.state}, ${countryName(s.country)}` : countryName(s.country)].filter(Boolean).join(", ");
}

export default async function SchoolPage({ params, searchParams }: Props) {
  const db = await getDb();
  const view = await getSchool(db, (await params).school);
  if (view.status === "not_found") notFound();
  const s = view.school;
  const sp = await searchParams;
  const cohort = await loadCohort(db);
  const filter = { ...parseFilter(sp), tier: null }; // one school: tier doesn't vary
  const report = campusReport(cohort, s.id, null, new Date(), { filter, field: fieldParam(sp) });
  const here = cohort.people.filter((p) => p.schoolId === s.id);
  const majors = majorOptions(here);
  const aims = aimOptions(cohort, here);
  const pseo = s.opeid ? await pseoIndustriesForSchool(db, s.opeid) : null;
  const invite = withVia(`${siteUrl()}/submit?ref=${encodeURIComponent(`school:${s.slug}`)}&school=${s.id}`, "school");
  const host = s.website ? s.website.replace(/^https?:\/\//, "").replace(/\/$/, "") : null;
  return (
    <article>
      <PageHead title={`${s.name}: recruiting census`} dateline={["School", schoolPlace(s), host, view.rank ? `Rank ${view.rank} of ${view.rankedSchools} by coverage` : null].filter((x): x is string => Boolean(x))}>
        <p className="standfirst mt-4">Where students go for, how it goes, and where they end up, including the plans that didn&apos;t work out. Built from paths students and alumni shared privately.</p>
      </PageHead>
      <CampusView report={report} schoolName={s.name} schoolSlug={s.slug} classYear={null} invite={invite} full={await hasFullAccess()} pseo={pseo} explore={{ filter, majors, aims, path: `/schools/${s.slug}` }} />
      <DecisionPrompt page="school" />
    </article>
  );
}
