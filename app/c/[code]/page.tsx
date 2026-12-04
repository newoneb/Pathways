// A club invite link (D-058): join the club, then add your path so it counts.
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ExitsView";
import { clubByCode } from "@/lib/clubs";
import { getDb } from "@/lib/db";
import { currentUserId } from "@/lib/session";
import { joinClubAction } from "@/app/clubs/actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Join your club on Aheadways", robots: { index: false } };

export default async function InvitePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const club = await clubByCode(await getDb(), code);
  if (!club) notFound();
  const signedIn = Boolean(await currentUserId().catch(() => null));
  return (
    <div className="max-w-xl">
      <PageHead title={`Join ${club.name}`}>
        <p className="standfirst mt-4">Your club is building its placements page: where members interned, where they started, and what they did when the first plan didn&apos;t work. Add your path and it counts. Nobody sees who joined or which path is yours.</p>
      </PageHead>
      <div className="mt-8 flex flex-wrap gap-3 border-t-2 border-ink pt-5">
        {signedIn ? (
          <form action={joinClubAction}>
            <input type="hidden" name="code" value={code} />
            <button className="btn">Join {club.name}</button>
          </form>
        ) : (
          <>
            <a href={`/api/clubs/ref?c=${code}`} className="btn">Add my path and join</a>
            <Link href={`/login?next=/c/${code}&why=join`} className="btn-quiet border border-rule">I&apos;ve added mine: sign in</Link>
          </>
        )}
      </div>
    </div>
  );
}
