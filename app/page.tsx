import Link from "next/link";
import { SearchBox } from "@/components/SearchBox";
import { getDb } from "@/lib/db";
import { howToBecomeTargets, planBTracks, schoolLeaderboard } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function Home() {
  const db = await getDb();
  const [tracks, targets, leaders] = await Promise.all([planBTracks(db), howToBecomeTargets(db), schoolLeaderboard(db, 5)]);
  return (
    <div className="space-y-10">
      <section className="pt-4">
        <h1 className="text-4xl font-semibold leading-tight sm:text-5xl">Where do people like you actually end up?</h1>
        <p className="mt-3 max-w-2xl text-lg text-muted">
          Real paths, including the ones where Plan A didn&apos;t work out. Choose a path or a Plan B with honest odds instead of guesses.
        </p>
        <div className="mt-6">
          <SearchBox />
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        <Link href="/plan-b" className="rounded-lg border border-rule bg-card p-4 no-underline hover:border-accent">
          <h2 className="text-lg font-semibold">Didn&apos;t get it?</h2>
          <p className="mt-1 text-sm text-muted">Where people went after no offer in banking, consulting, tech and more.</p>
        </Link>
        <Link href="/how-to-become" className="rounded-lg border border-rule bg-card p-4 no-underline hover:border-accent">
          <h2 className="text-lg font-semibold">How to become…</h2>
          <p className="mt-1 text-sm text-muted">The routes people actually took into a role, including the unglamorous ones.</p>
        </Link>
        <Link href="/match" className="rounded-lg border border-rule bg-card p-4 no-underline hover:border-accent">
          <h2 className="text-lg font-semibold">People like you</h2>
          <p className="mt-1 text-sm text-muted">Your school, major and GPA band in; real outcomes with honest uncertainty out.</p>
        </Link>
      </section>

      {tracks.length > 0 ? (
        <section>
          <h2 className="text-2xl font-semibold">Plan B pages</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {tracks.map((t) => (
              <li key={t.slug}>
                <Link href={`/plan-b/${t.slug}`} className="inline-block rounded-full border border-rule bg-card px-3 py-1 text-sm hover:border-accent">
                  Didn&apos;t get {t.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {targets.length > 0 ? (
        <section>
          <h2 className="text-2xl font-semibold">How people became…</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {targets.slice(0, 12).map((t) => (
              <li key={t.slug}>
                <Link href={`/how-to-become/${t.slug}`} className="inline-block rounded-full border border-rule bg-card px-3 py-1 text-sm hover:border-accent">
                  {t.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {leaders.length > 0 ? (
        <section>
          <h2 className="text-2xl font-semibold">Most-mapped schools</h2>
          <ol className="mt-3 divide-y divide-rule/70 rounded-lg border border-rule bg-card">
            {leaders.map((s) => (
              <li key={s.slug} className="flex items-center justify-between px-4 py-2 text-sm">
                <Link href={`/schools/${s.slug}`} className="font-medium">
                  {s.rank}. {s.name}
                </Link>
                <span className="text-muted">{s.paths.status === "ok" ? `${s.paths.band} paths` : ""}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <section className="rounded-lg bg-accent-soft p-5">
        <h2 className="text-xl font-semibold">Add your path. Unlock everything.</h2>
        <p className="mt-1 text-sm">
          Tell us what you tried for and how it went. It takes under 3 minutes, stays anonymous, and unlocks full breakdowns for 30 days.
        </p>
        <Link href="/submit" className="mt-3 inline-block rounded-md bg-accent px-4 py-2 text-sm font-medium text-white no-underline">
          Add your path
        </Link>
      </section>
    </div>
  );
}
