"use server";
// Clubs (D-058): create one, join through an invite link, leave.
import { redirect } from "next/navigation";
import { createClub, joinClub, leaveClub } from "@/lib/clubs";
import { getDb } from "@/lib/db";
import { currentUserId } from "@/lib/session";

export async function createClubAction(form: FormData) {
  const userId = await currentUserId();
  if (!userId) redirect("/login?next=/clubs/new&why=club");
  const school = String(form.get("school") ?? "");
  const r = await createClub(await getDb(), userId, String(form.get("name") ?? ""), /^\d+$/.test(school) ? Number(school) : null);
  redirect(r.ok ? `/clubs/${r.slug}?new=1` : `/clubs/new?error=${encodeURIComponent(r.error)}${r.existing ? `&existing=${r.existing}` : ""}`);
}

export async function joinClubAction(form: FormData) {
  const code = String(form.get("code") ?? "");
  const userId = await currentUserId();
  if (!userId) redirect(`/login?next=/c/${code}&why=join`);
  const club = await joinClub(await getDb(), userId, code);
  redirect(club ? `/clubs/${club.slug}?joined=1` : "/clubs/new");
}

export async function leaveClubAction(form: FormData) {
  const userId = await currentUserId();
  if (!userId) redirect("/login");
  await leaveClub(await getDb(), userId, Number(form.get("club")));
  redirect("/account");
}
