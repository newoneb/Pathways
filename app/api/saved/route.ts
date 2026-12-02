// Saved links (comparisons, reports) for signed-in people.
import { getDb } from "@/lib/db";
import { deleteSavedLink, saveLink } from "@/lib/profile";
import { currentUserId } from "@/lib/session";

export async function POST(req: Request) {
  const userId = await currentUserId();
  if (!userId) return Response.json({ ok: false, error: "Sign in first." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { kind?: string; title?: string; path?: string };
  const ok = await saveLink(await getDb(), userId, String(body.kind ?? ""), String(body.title ?? ""), String(body.path ?? ""));
  return Response.json({ ok }, { status: ok ? 200 : 400 });
}

export async function DELETE(req: Request) {
  const userId = await currentUserId();
  if (!userId) return Response.json({ ok: false }, { status: 401 });
  await deleteSavedLink(await getDb(), userId, Number(new URL(req.url).searchParams.get("id")));
  return Response.json({ ok: true });
}
