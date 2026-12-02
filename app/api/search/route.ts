import { getDb } from "@/lib/db";
import { search, type SearchKind } from "@/lib/search";

const KINDS = new Set<SearchKind>(["org", "group", "school", "track", "role"]);

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams.get("q") ?? "";
  const kinds = (url.searchParams.get("kinds") ?? "org,group,school,track,role").split(",").filter((k): k is SearchKind => KINDS.has(k as SearchKind));
  const hits = await search(await getDb(), q, kinds.length ? kinds : undefined);
  // The directory changes at most monthly: browsers keep an answer for 5 minutes and Netlify's
  // edge serves repeats for a day without touching the function or the database.
  return Response.json(
    { hits },
    {
      headers: {
        "cache-control": "public, max-age=300",
        "netlify-cdn-cache-control": "public, durable, s-maxage=86400, stale-while-revalidate=604800",
      },
    },
  );
}
