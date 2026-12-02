import Link from "next/link";
import { PageHead } from "@/components/ExitsView";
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
      <div className="max-w-xl">
        <PageHead title="Your account" />
        <p className="mt-6">
          <Link href="/login" className="font-semibold text-accent-ink underline">
            Sign in with your email
          </Link>{" "}
          to manage or delete your data.
        </p>
      </div>
    );
  }
  const verifiedCount = account.profiles.filter((p) => p.verifiedAt).length;
  return (
    <div className="max-w-2xl">
      <PageHead title="Your account" />
      {verified ? (
        <p className="lock mt-6" data-testid="verified-banner" role="status">
          Verified. Your path now counts fully after the next hourly update.
        </p>
      ) : null}
      <dl className="mt-8 border-t-2 border-ink">
        <div className="flex items-baseline justify-between gap-4 border-b border-rule py-3">
          <dt className="text-ink-2">Email</dt>
          <dd className="font-medium">{account.email}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-b border-rule py-3">
          <dt className="text-ink-2">Submissions</dt>
          <dd className="tabular font-medium">
            {account.profiles.length} ({verifiedCount} verified)
          </dd>
        </div>
      </dl>
      <div className="mt-4 flex items-center gap-6">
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
          This permanently deletes your account and every path you submitted. Aggregates are recalculated right away. It can&apos;t be undone.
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
