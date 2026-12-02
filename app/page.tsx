import Link from "next/link";
import { SearchBox } from "@/components/SearchBox";
import { getDb } from "@/lib/db";
import { directoryCounts, howToBecomeTargets, orgsByName, planBTracks, schoolLeaderboard } from "@/lib/queries";

export const dynamic = "force-dynamic";

const FIRMS = ["Goldman Sachs", "McKinsey & Company", "Blackstone", "Citadel", "Google", "Evercore"];
const fmt = (n: number) => n.toLocaleString("en-US");

function IndexColumn({ title, href, blurb, links }: { title: string; href: string; blurb: string; links: { href: string; label: string }[] }) {
  return (
    <section className="border-t-2 border-ink pt-3">
      <h2 className="text-2xl">
        <Link href={href} className="no-underline hover:underline">
          {title}
        </Link>
      </h2>
      <p className="mt-2 text-ink-2">{blurb}</p>
      {links.length > 0 ? (
        <ul className="mt-3">
          {links.map((l) => (
            <li key={l.href} className="border-b border-rule">
              <Link href={l.href} className="flex min-h-11 items-center no-underline hover:text-accent-ink hover:underline">
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export default async function Home() {
  const db = await getDb();
  const [tracks, targets, leaders, counts, firms] = await Promise.all([planBTracks(db), howToBecomeTargets(db), schoolLeaderboard(db, 5), directoryCounts(db), orgsByName(db, FIRMS)]);
  return (
    <div className="space-y-16 sm:space-y-20">
      <section className="max-w-4xl">
        <h1 className="display">Where people actually went next</h1>
        <p className="mt-5 max-w-2xl text-lg text-ink-2 sm:text-xl">
          Career paths after banks, funds, consulting firms, tech companies and schools, including what people did when the offer didn&apos;t come. Counted
          from verified submissions; every figure covers five people or more.
        </p>
        <div className="mt-8 max-w-3xl">
          <SearchBox />
          <p className="note tabular mt-3">
            The directory covers {fmt(counts.orgs)} firms and employers and {fmt(counts.schools)} universities.
          </p>
        </div>
      </section>

      <div className="grid gap-x-10 gap-y-12 md:grid-cols-3">
        <IndexColumn
          title="Exits by firm"
          href="/search"
          blurb="Where people went after a bank, fund, consulting firm or company, and how long they stayed."
          links={firms.map((f) => ({ href: `/exits/${f.slug}`, label: f.name }))}
        />
        <IndexColumn
          title="Plan B"
          href="/plan-b"
          blurb="Where people went after recruiting for a track and getting no offer."
          links={tracks.slice(0, 6).map((t) => ({ href: `/plan-b/${t.slug}`, label: `Didn't get ${t.name}` }))}
        />
        <IndexColumn
          title="How to become"
          href="/how-to-become"
          blurb="The routes people actually took into a role, ranked by how many took the whole route."
          links={targets.slice(0, 6).map((t) => ({ href: `/how-to-become/${t.slug}`, label: t.name }))}
        />
      </div>

      {leaders.length > 0 ? (
        <section className="max-w-3xl">
          <h2 className="section-head">Most-mapped schools</h2>
          <p className="mt-2 text-ink-2">Schools with the most verified paths so far. A count of contributions, not a ranking of schools.</p>
          <ol className="mt-4 border-t border-ink">
            {leaders.map((s) => (
              <li key={s.slug} className="flex items-baseline justify-between gap-4 border-b border-rule py-2.5">
                <span>
                  <span className="tabular mr-3 inline-block w-5 text-sm text-ink-2">{s.rank}</span>
                  <Link href={`/schools/${s.slug}`} className="font-medium no-underline hover:underline">
                    {s.name}
                  </Link>
                </span>
                <span className="tabular shrink-0 text-sm text-ink-2">{s.paths.status === "ok" ? `${s.paths.band.replace("-", "–")} verified paths` : ""}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <section className="grid gap-x-14 gap-y-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div>
          <h2 className="section-head">How the numbers work</h2>
          <p className="mt-3 text-ink-2">
            Every table on Exits carries the same notes. They are the privacy rules, and they are why a figure can be trusted without exposing anyone.
          </p>
        </div>
        <ol className="space-y-4 border-t-2 border-ink pt-4 md:mt-0">
          <li className="grid grid-cols-[1.5rem_1fr] gap-x-2">
            <span className="font-semibold text-accent">1</span>
            <p>
              <strong className="font-semibold">Verified paths only.</strong> A figure appears once five people whose email links were confirmed stand behind it, and
              counts are shown as ranges (5–9, 10–19, 20–49, 50+).
            </p>
          </li>
          <li className="grid grid-cols-[1.5rem_1fr] gap-x-2">
            <span className="font-semibold text-accent">2</span>
            <p>
              <strong className="font-semibold">Rounded shares.</strong> Percentages are rounded to 5%, and neighbouring cells are hidden together so a small one
              can&apos;t be worked out by subtraction.
            </p>
          </li>
          <li className="grid grid-cols-[1.5rem_1fr] gap-x-2">
            <span className="font-semibold text-accent">3</span>
            <p>
              <strong className="font-semibold">Small firms roll up.</strong> A firm or group with fewer than 15 verified paths is counted only as part of its
              category.{" "}
              <Link href="/privacy" className="underline">
                All the rules
              </Link>
            </p>
          </li>
        </ol>
      </section>

      <section className="border-y-2 border-ink py-8 sm:flex sm:items-center sm:justify-between sm:gap-10">
        <div className="max-w-2xl">
          <h2 className="text-3xl">Add your path</h2>
          <p className="mt-2 text-ink-2">
            What you tried for, how it went and where you went next. Five short steps, about three minutes, anonymous. It unlocks every full table for 30 days.
          </p>
        </div>
        <Link href="/submit" className="btn mt-5 sm:mt-0 sm:shrink-0">
          Add your path
        </Link>
      </section>
    </div>
  );
}
