// Club names for the "create your club's page" form (D-069), so people pick the existing club instead of
// typing a new spelling of it. Club names and schools are public on club pages already.
import { getDb } from "@/lib/db";
import { searchClubs } from "@/lib/clubs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const school = url.searchParams.get("school");
  const hits = await searchClubs(await getDb(), url.searchParams.get("q") ?? "", school && /^\d+$/.test(school) ? Number(school) : null);
  return Response.json({ hits: hits.map((h) => ({ id: h.id, name: h.name, slug: h.slug, school: h.school })) }, { headers: { "cache-control": "private, max-age=30", "netlify-cdn-cache-control": "no-store", "netlify-vary": "query" } });
}
