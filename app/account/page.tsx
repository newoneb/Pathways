// Your account (brief §9, §12): your path and how to add to it, verification, reminders, invites, saved
// links, and one-click deletion. Only you see this page.
import Link from "next/link";
import { CopyLink } from "@/components/CopyLink";
import { PageHead } from "@/components/ExitsView";
import { Fact } from "@/components/Insight";
import { accountSummary } from "@/lib/account";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/env";
import { alertsOf } from "@/lib/alerts";
import { clubsOf } from "@/lib/clubs";
import { inviteCode, latestProfile, pathSummary, remindersOn, savedLinksOf } from "@/lib/profile";
import { leaveClubAction } from "@/app/clubs/actions";
import { alertAction } from "@/app/live/actions";
import { currentUserId } from "@/lib/session";
import { confirmProfileAction, remindersAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your account", robots: { index: false } };
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ verified?: string }> }) {
  const { verified } = await searchParams;
  const userId = await currentUserId();
  const db = await getDb();
  const account = userId ? await accountSummary(db, userId) : null;
  if (!account || !userId) {
    return (
      <div className="max-w-xl">
        <PageHead title="Your account" />
        <p className="mt-6">
          <Link href="/login" className="font-semibold text-accent-ink underline">
            Sign in with your email
          </Link>{" "}
          to see, update or delete your data.
        </p>
      </div>
    );
  }
  const profile = await latestProfile(db, userId);
  const summary = profile ? await pathSummary(db, profile.id) : null;
  const user = { reminders: await remindersOn(db, userId) };
  const code = await inviteCode(db, userId);
  const saved = await savedLinksOf(db, userId);
  const [alerts, clubs] = await Promise.all([alertsOf(db, userId), clubsOf(db, userId)]);
  const verifiedCount = account.profiles.filter((p) => p.verifiedAt).length;
  return (
    <div className="max-w-3xl">
      <PageHead title="Your account" />
      {verified ? (
        <p className="lock mt-6" data-testid="verified-banner" role="status">
          Verified. Your path now counts fully after the next hourly update.
        </p>
      ) : null}
      <dl className="mt-8 border-t-2 border-ink">
        <Fact label="Email (never shown to anyone)" value={<span className="font-sans text-base font-medium">{account.email}</span>} />
        <Fact label="Your path" value={summary ? [plural(summary.positions, "job"), plural(summary.attempts, "attempt"), plural(summary.offers, "offer")].join(" · ") : "Not added yet"} />
        <Fact label="Submissions" value={`${account.profiles.length} (${verifiedCount} verified)`} />
      </dl>

      {profile && !profile.verifiedAt ? (
        <form action={confirmProfileAction} className="lock mt-6 space-y-2">
          <input type="hidden" name="profileId" value={profile.id} />
          <p>
            Your latest submission (class of {profile.gradYear}, added {profile.createdAt.toISOString().slice(0, 10)}) isn&apos;t verified yet, so it counts at a quarter weight. You&apos;re signed in with this email, so you can confirm it&apos;s yours here.
          </p>
          <button className="btn">Yes, this is mine: verify it</button>
        </form>
      ) : null}

      <section className="mt-12 space-y-3">
        <h2 className="section-head">Keep your path current</h2>
        <p className="text-ink-2">Partial is fine. Fix mistakes, or add jobs, recruiting attempts and offers whenever something changes; every update makes the numbers better for the next person.</p>
        <div className="flex flex-wrap gap-3">
          <Link href={profile ? "/account/path" : "/submit"} className="btn">
            {profile ? "Edit or add to my path" : "Add my path"}
          </Link>
          <Link href="/checkin" className="btn-quiet border border-rule no-underline">
            Satisfaction check-in
          </Link>
          <Link href="/tracker" className="btn-quiet border border-rule no-underline">
            Recruiting tracker
          </Link>
          <Link href="/wrapped" className="btn-quiet border border-rule no-underline">
            Recruiting Wrapped
          </Link>
        </div>
        <form action={remindersAction} className="pt-2">
          <input type="hidden" name="on" value={user?.reminders ? "0" : "1"} />
          <p className="text-sm">
            Yearly reminder email: <strong>{user?.reminders ? "on" : "off"}</strong>.{" "}
            <button className="text-accent-ink underline">{user?.reminders ? "Turn off" : "Turn on"}</button>
          </p>
        </form>
      </section>

      <section className="mt-12 space-y-3" id="alerts">
        <h2 className="section-head">Firm alerts</h2>
        {alerts.length ? (
          <ul className="divide-y divide-rule border-y border-rule">
            {alerts.map((a) => (
              <li key={a.orgId} className="flex items-center justify-between gap-3 py-2">
                <Link href={`/exits/${a.slug}`} className="no-underline hover:underline">{a.org}</Link>
                <form action={alertAction}>
                  <input type="hidden" name="org" value={a.orgId} />
                  <input type="hidden" name="off" value="1" />
                  <input type="hidden" name="back" value="/account" />
                  <button className="btn-quiet !min-h-9 text-sm text-ink-2">Stop</button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ink-2">None yet. On the <Link href="/live" className="underline">live board</Link>, tap &quot;Alert me&quot; on a firm to get an email when it opens and three days before it closes.</p>
        )}
      </section>

      <section className="mt-12 space-y-3" id="clubs">
        <h2 className="section-head">Your clubs</h2>
        {clubs.length ? (
          <ul className="divide-y divide-rule border-y border-rule">
            {clubs.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                <Link href={`/clubs/${c.slug}`} className="no-underline hover:underline">{c.name}</Link>
                <form action={leaveClubAction}>
                  <input type="hidden" name="club" value={c.id} />
                  <button className="btn-quiet !min-h-9 text-sm text-ink-2">Leave</button>
                </form>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="text-ink-2"><Link href="/account/path#clubs" className="underline">Add the clubs you&apos;ve been in</Link> on your path. Run a club? <Link href="/clubs/new" className="underline">Create its placements page</Link>: one invite link, and it fills in as members add their paths.</p>
      </section>

      <section className="mt-12 space-y-3">
        <h2 className="section-head">Invite friends and classmates</h2>
        <p className="text-ink-2">The more people from your school and field add their paths, the more of the numbers that matter to you can be shown. Your link doesn&apos;t reveal who you are.</p>
        <div className="max-w-xl">
          <CopyLink url={`${siteUrl()}/i/${code}`} />
        </div>
      </section>

      {saved.length ? (
        <section className="mt-12 space-y-2">
          <h2 className="section-head">Saved</h2>
          <ul className="space-y-1">
            {saved.map((s) => (
              <li key={s.id}>
                <Link className="underline" href={s.path}>
                  {s.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="mt-10 flex items-center gap-6">
        {account.isAdmin ? (
          <Link href="/admin" className="btn-quiet text-accent-ink">
            Admin
          </Link>
        ) : null}
        <form action="/api/auth/logout" method="post">
          <button className="btn-quiet text-ink-2">Sign out</button>
        </form>
      </div>
      <section className="mt-12 border border-alert/50 bg-alert-tint p-5">
        <h2 className="text-2xl">Delete everything</h2>
        <p className="mt-2 max-w-[60ch]">
          This permanently deletes your account, every path you submitted, your tracker, check-ins and Wrapped cards. Aggregates are recalculated right away. It can&apos;t be undone.
        </p>
        <form action="/api/account/delete" method="post" className="mt-4 space-y-4">
          <label className="flex items-center gap-3">
            <input type="checkbox" required className="size-4 accent-[#a93a1c]" /> I understand this can&apos;t be undone.
          </label>
          <button className="btn bg-alert hover:bg-[#8d2f16]">Delete my account and data</button>
        </form>
      </section>
    </div>
  );
}
