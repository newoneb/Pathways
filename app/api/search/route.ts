import { getDb } from "@/lib/db";
import { search, type SearchKind } from "@/lib/search";

const KINDS = new Set<SearchKind>(["org", "group", "school", "track", "role"]);

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams.get("q") ?? "";
  const kinds = (url.searchParams.get("kinds") ?? "org,group,school,track,role").split(",").filter((k): k is SearchKind => KINDS.has(k as SearchKind));
  const hits = await search(await getDb(), q, kinds.length ? kinds : undefined);
  // Browser-only caching. Netlify's shared cache would key this response by path alone and serve
  // one query's answer to every query, so it is told not to store it and to vary by query anyway.
  return Response.json(
    { hits },
    {
      headers: {
        "cache-control": "private, max-age=60",
        "netlify-cdn-cache-control": "no-store",
        "netlify-vary": "query",
      },
    },
  );
}
