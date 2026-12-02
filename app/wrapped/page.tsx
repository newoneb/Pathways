// Recruiting Wrapped (brief §6): your season in one shareable card, built from your tracker.
import Link from "next/link";
import { PageHead } from "@/components/ExitsView";
import { LoginForm } from "@/components/LoginForm";
import { WrappedBuilder } from "@/components/WrappedBuilder";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/env";
import { currentUserId } from "@/lib/session";
import { listApps } from "@/lib/tracker";
import { myCards, wrappedStats } from "@/lib/wrapped";

export const dynamic = "force-dynamic";
export const metadata = { title: "Recruiting Wrapped", description: "Your recruiting season in one card: applications, interviews, offers, the pivots. Share it with friends, your class or LinkedIn." };

export default async function WrappedPage({ searchParams }: { searchParams: Promise<{ cycle?: string }> }) {
  const userId = await currentUserId();
  if (!userId)
    return (
      <div className="max-w-xl">
        <PageHead title="Recruiting Wrapped">
          <p className="standfirst mt-4">Your recruiting season in one card: applications, interviews, offers, the pivots nobody saw coming. Built from your tracker, shared only if and how you choose.</p>
        </PageHead>
        <div className="mt-8"><LoginForm /></div>
      </div>
    );
  const db = await getDb();
  const apps = await listApps(db, userId);
  const cycles = [...new Set(apps.map((a) => a.cycleYear))].sort((a, b) => b - a);
  const sp = await searchParams;
  const cycle = sp.cycle && /^\d{4}$/.test(sp.cycle) ? Number(sp.cycle) : cycles[0] ?? new Date().getFullYear();
  if (!apps.length)
    return (
      <div className="max-w-xl">
        <PageHead title="Recruiting Wrapped" />
        <p className="mt-6 text-ink-2">Your Wrapped is built from your recruiting tracker. Add the places you applied, and your card fills itself in.</p>
        <p className="mt-4"><Link href="/tracker" className="btn">Open the tracker</Link></p>
      </div>
    );
  const stats = await wrappedStats(db, userId, cycle);
  const cards = (await myCards(db, userId)).map((c) => ({ token: c.token, headline: String((c.data as { headline?: string }).headline ?? "Card"), createdAt: c.createdAt.toISOString().slice(0, 10) }));
  return (
    <div>
      <PageHead title={`Your ${cycle} recruiting, wrapped`}>
        <p className="standfirst mt-4">Pick what to show. Your card is a frozen copy of only those numbers; take it down any time and the link stops working.</p>
      </PageHead>
      {cycles.length > 1 ? (
        <nav aria-label="Recruiting cycle" className="mt-6 flex flex-wrap gap-2">
          {cycles.map((y) => <Link key={y} href={`/wrapped?cycle=${y}`} aria-pressed={y === cycle} className="seg inline-block no-underline">{y}</Link>)}
        </nav>
      ) : null}
      <div className="mt-10">
        <WrappedBuilder stats={stats} site={siteUrl()} cards={cards} />
      </div>
    </div>
  );
}
