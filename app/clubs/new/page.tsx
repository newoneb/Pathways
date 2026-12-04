// Create a club page (D-058).
import { PageHead } from "@/components/ExitsView";
import { ClubForm } from "@/components/ClubForm";
import Link from "next/link";
import { currentUserId } from "@/lib/session";
import { redirect } from "next/navigation";
import { createClubAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Create your club's placements page", robots: { index: false } };

export default async function NewClubPage({ searchParams }: { searchParams: Promise<{ error?: string; existing?: string }> }) {
  if (!(await currentUserId())) redirect("/login?next=/clubs/new&why=club");
  const { error, existing } = await searchParams;
  return (
    <div className="max-w-xl">
      <PageHead title="Your club's placements page">
        <p className="standfirst mt-4">Share one link with your members. As they add their paths, the page fills in: where members interned, first jobs, and what people did when plan A didn&apos;t work. No names, ever; every number needs five people.</p>
      </PageHead>
      {error ? (
        <p className="mt-6 border border-alert bg-alert-tint p-3 text-alert" role="alert">
          {error}
          {existing && /^[a-z0-9-]+$/.test(existing) ? (
            <>
              {" "}
              <Link href={`/clubs/${existing}`} className="underline">See its page</Link>.
            </>
          ) : null}
        </p>
      ) : null}
      <ClubForm action={createClubAction} />
    </div>
  );
}
