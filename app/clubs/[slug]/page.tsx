// A club's placements page (D-058): the campus census, over members who added their paths.
import Link from "next/link";
import { notFound } from "next/navigation";
import { CampusView } from "@/components/CampusView";
import { PageHead } from "@/components/ExitsView";
import { clubBySlug, clubReport, isMember, memberBand } from "@/lib/clubs";
import { loadCohort } from "@/lib/cohort";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/env";
import { currentUserId, hasFullAccess } from "@/lib/session";
import { withVia } from "@/lib/via";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const club = await clubBySlug(await getDb(), (await params).slug);
  return club ? { title: `${club.name}${club.school ? ` (${club.school})` : ""}: placements`, description: `Where ${club.name} members interned and started, from paths members shared privately.` } : {};
}

const BANDS: Record<string, string> = { "5-9": "5–9", "10-19": "10–19", "20-49": "20–49", "50+": "50+" };

export default async function ClubPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ new?: string; joined?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const db = await getDb();
  const club = await clubBySlug(db, slug);
  if (!club) notFound();
  const userId = await currentUserId().catch(() => null);
  const [member, members, cohort, full] = await Promise.all([isMember(db, userId, club.id), memberBand(db, club.id), loadCohort(db), hasFullAccess()]);
  const report = clubReport(cohort, club.id);
  const invite = withVia(`${siteUrl()}/c/${club.inviteCode}`, "club");
  return (
    <div>
      <PageHead title={`${club.name}: placements`} dateline={[club.school ?? "Club", members ? `${BANDS[members]} members joined` : "Under 5 members joined so far"]}>
        <p className="standfirst mt-4">Where members interned, where they started, and what they did when the first plan didn&apos;t work. Built from paths members shared privately; every number needs five people.</p>
      </PageHead>
      {sp.new ? <p className="lock mt-6" role="status">Your page is live. Share the invite link with members: the page fills in as they add their paths.</p> : null}
      {sp.joined ? <p className="lock mt-6" role="status">You&apos;re in. <Link href="/account/path" className="underline">Add or update your path</Link> so it counts.</p> : null}
      <CampusView
        report={report}
        schoolName={club.name}
        schoolSlug={club.schoolSlug ?? ""}
        classYear={null}
        invite={member ? invite : `${siteUrl()}/clubs/${club.slug}`}
        full={full}
        pseo={null}
        club
      />
      {!member ? <p className="note mt-6">In {club.name}? <Link href="/account/path#clubs" className="underline">Add it to your path</Link> so your path counts here. Leading a different club? <Link href="/clubs/new" className="underline">Create its page</Link>.</p> : null}
    </div>
  );
}
