// Create a club page (D-058).
import { PageHead } from "@/components/ExitsView";
import { SchoolField } from "@/components/SchoolField";
import { currentUserId } from "@/lib/session";
import { redirect } from "next/navigation";
import { createClubAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Create your club's placements page", robots: { index: false } };

export default async function NewClubPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!(await currentUserId())) redirect("/login?next=/clubs/new&why=club");
  const { error } = await searchParams;
  return (
    <div className="max-w-xl">
      <PageHead title="Your club's placements page">
        <p className="standfirst mt-4">Share one link with your members. As they add their paths, the page fills in: where members interned, first jobs, and what people did when plan A didn&apos;t work. No names, ever; every number needs five people.</p>
      </PageHead>
      {error ? <p className="mt-6 border border-alert bg-alert-tint p-3 text-alert" role="alert">{error}</p> : null}
      <form action={createClubAction} className="mt-8 space-y-5 border-t-2 border-ink pt-5">
        <label className="block"><span className="label">Club name</span><input name="name" required maxLength={80} className="field" placeholder="e.g. TAMID Group" /></label>
        <SchoolField initial={{ id: null, label: "" }} />
        <button className="btn">Create the page</button>
      </form>
    </div>
  );
}
