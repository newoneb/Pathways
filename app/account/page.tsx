import Link from "next/link";
import { accountSummary } from "@/lib/account";
import { getDb } from "@/lib/db";
import { currentUserId } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your account", robots: { index: false } };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ verified?: string }> }) {
  const { verified } = await searchParams;
  const userId = await currentUserId();
  const account = userId ? await accountSummary(await getDb(), userId) : null;
  if (!account) {
    return (
      <div className="max-w-md">
        <h1 className="text-3xl font-semibold">Your account</h1>
        <p className="mt-2 text-sm">
          <Link href="/login" className="text-accent underline">Sign in with your email</Link> to manage or delete your data.
        </p>
      </div>
    );
  }
  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-3xl font-semibold">Your account</h1>
      {verified ? <p className="rounded-md bg-accent-soft p-3 text-sm" data-testid="verified-banner">Verified. Your path now counts fully after the next hourly update.</p> : null}
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div><dt className="text-muted">Email</dt><dd className="font-medium">{account.email}</dd></div>
        <div><dt className="text-muted">Submissions</dt><dd className="font-medium">{account.profiles.length} ({account.profiles.filter((p) => p.verifiedAt).length} verified)</dd></div>
      </dl>
      {account.isAdmin ? <p><Link href="/admin" className="text-accent underline">Admin</Link></p> : null}
      <form action="/api/auth/logout" method="post">
        <button className="text-sm text-muted underline">Sign out</button>
      </form>
      <section className="rounded-lg border border-warm/40 bg-warm-soft p-4">
        <h2 className="text-lg font-semibold">Delete everything</h2>
        <p className="mt-1 text-sm">This permanently deletes your account and every path you submitted. Aggregates are recalculated right away. It can&apos;t be undone.</p>
        <form action="/api/account/delete" method="post" className="mt-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" required /> I understand this can&apos;t be undone.
          </label>
          <button className="mt-3 rounded-md bg-warm px-4 py-2 text-sm font-medium text-white">Delete my account and data</button>
        </form>
      </section>
    </div>
  );
}
