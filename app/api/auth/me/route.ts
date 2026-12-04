// Whether this browser is signed in (D-073), so the header can stay right as people move between tabs.
// The answer is one boolean: no identity, nothing cached.
import { currentUserId } from "@/lib/session";

export async function GET() {
  const signedIn = Boolean(await currentUserId().catch(() => null));
  return Response.json({ signedIn }, { headers: { "cache-control": "no-store", "netlify-cdn-cache-control": "no-store" } });
}
