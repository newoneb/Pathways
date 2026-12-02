// "People like you" grew into Career Twins (brief §1). Old links keep working.
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { trackOptions } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function MatchRedirect({ searchParams }: { searchParams: Promise<{ school?: string; major?: string; gpa?: string; track?: string }> }) {
  const sp = await searchParams;
  const p = new URLSearchParams();
  if (sp.school && /^\d+$/.test(sp.school)) p.set("school", sp.school);
  if (sp.major && /^\d{2}$/.test(sp.major)) p.set("major", sp.major);
  if (sp.gpa) p.set("gpa", sp.gpa);
  if (sp.track) {
    const t = (await trackOptions(await getDb())).find((x) => x.slug === sp.track);
    if (t) p.set("track", String(t.id));
  }
  redirect(`/twins${p.size ? `?${p.toString()}` : ""}`);
}
