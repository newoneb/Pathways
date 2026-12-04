// Home (brief §11, restored in D-061): lots of real information up front, and a way to compare yourself straight away.
import Link from "next/link";
import { SearchBox } from "@/components/SearchBox";
import { TwinsForm } from "@/components/TwinsForm";
import { board, currentCycle, daysUntil } from "@/lib/board";
import { SECTOR_BLURBS, careerDirectory } from "@/lib/careers";
import { getDb } from "@/lib/db";
import { directoryCounts, orgsByName, planBTracks, schoolLeaderboard, trackOptions } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Aheadways: see where people like you actually ended up",
  description: "Real career outcomes from people with your background, experience and ambitions, including those whose original plans didn't work out.",
};

const FIRMS = ["Goldman Sachs", "McKinsey & Company", "Blackstone", "Citadel", "Google", "Evercore"];
const fmt = (n: number) => n.toLocaleString("en-US");
const shortDate = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

const QUESTIONS: [string, string, string][] = [
  ["Which offer should I take?", "Compare employers, roles or industries by what happened next: exits, pay, hours, promotions and regret.", "/compare"],
  ["What if I don't get it?", "Where people like you went instead when plan A didn't work, and how it turned out.", "/plan-b"],
  ["Who's recruiting right now?", "Which firms are open, when they close, and when students tracking them heard back.", "/live"],
  ["Is my recruiting on track?", "Track every application in one tap and see where your funnel narrows against people like you.", "/tracker"],
  ["Would they do it again?", "The Satisfaction Index: expectations against reality, by industry, role, employer and school.", "/satisfaction"],
  ["Where do people from my school end up?", "Each campus's recruiting census, with class pages and an invite link.", "/schools"],
  ["How do people actually become one?", "The routes people really took into a role, ranked by how many took them.", "/how-to-become"],
  ["Where do my club's members land?", "A placements page for your club, filled in by members with no names attached.", "/clubs/new"],
];

export default async function Home() {
  const db = await getDb();
  const cycle = currentCycle();
  const today = new Date().toISOString().slice(0, 10);
  const [tracks, leaders, counts, firms, planB, live, sectors] = await Promise.all([
    trackOptions(db),
    schoolLeaderboard(db, 5),
    directoryCounts(db),
    orgsByName(db, FIRMS),
    planBTracks(db),
    board(db, cycle, { today }),
    careerDirectory(db),
  ]);
  const pathCount = sectors.reduce((n, x) => n + x.paths.length, 0);
  const openNow = live.filter((r) => r.postings.some((p) => p.status === "open"));
  const recruiting = (openNow.length ? openNow : live).slice(0, 6);
  return (
    <div className="space-y-16 sm:space-y-20">
      <section className="grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="max-w-3xl">
          <h1 className="display">See where people like you actually ended up.</h1>
          <p className="mt-5 max-w-2xl text-lg text-ink-2 sm:text-xl">
            Explore real career outcomes from people with your background, experience and ambitions, including those whose original plans didn&apos;t work out.
          </p>
          <p className="mt-6 max-w-2xl">
            LinkedIn shows where people landed. Aheadways shows how they got there: what they tried for, what didn&apos;t work, what they chose instead, and whether they&apos;d do it again.
          </p>
          <div className="mt-8 max-w-2xl">
            <SearchBox />
            <p className="note tabular mt-3">
              Or look up any of {fmt(counts.orgs)} employers and {fmt(counts.schools)} universities.
            </p>
          </div>
        </div>
        <div>
          <p className="font-semibold">Compare yourself: find your career twins</p>
          <TwinsForm
            compact
            tracks={tracks}
            defaults={{ school: { id: null, label: "" }, major: "45", gpa: "3.4-3.69", track: "", first: "", sm: "tier", gm: "near", um: true, ut: true, uf: false }}
          />
        </div>
      </section>

      <section>
        <h2 className="section-head">What are you deciding?</h2>
        <ol className="mt-2 grid gap-x-10 md:grid-cols-2">
          {QUESTIONS.map(([q, a, href], i) => (
            <li key={href} className="border-b border-rule">
              <Link href={href} className="group grid grid-cols-[2rem_1fr] gap-x-3 py-5 no-underline">
                <span className="tabular font-display text-2xl font-semibold leading-none text-accent">{i + 1}</span>
                <span>
                  <span className="block font-display text-2xl font-semibold group-hover:text-accent-ink group-hover:underline">{q}</span>
                  <span className="mt-1 block text-ink-2">{a}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="careers">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="careers" className="section-head">{pathCount} career paths, not just finance</h2>
          <Link href="/careers" className="text-sm font-semibold text-accent-ink underline">See them all</Link>
        </div>
        <ul className="mt-4 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
          {sectors
            .filter((s) => s.id !== "school")
            .map((s) => (
              <li key={s.id} className="border-t border-rule pt-3">
                <Link href={`/careers#${s.id}`} className="font-display text-xl font-semibold no-underline hover:text-accent-ink hover:underline">{s.name}</Link>
                <p className="mt-1 text-sm text-ink-2">{SECTOR_BLURBS[s.id]}</p>
                <p className="mt-2 text-sm">
                  {s.paths.slice(0, 4).map((p, i) => (
                    <span key={p.slug}>
                      {i ? " · " : ""}
                      <Link href={`/twins?track=${p.id}`} className="underline decoration-rule underline-offset-2 hover:text-accent-ink">{p.name}</Link>
                    </span>
                  ))}
                  {s.paths.length > 4 ? <span className="text-ink-2"> · +{s.paths.length - 4} more</span> : null}
                </p>
              </li>
            ))}
        </ul>
      </section>

      <div className="grid gap-x-10 gap-y-12 md:grid-cols-2 lg:grid-cols-4">
        <section className="border-t-2 border-ink pt-3" aria-labelledby="live-now">
          <h2 id="live-now" className="text-2xl">
            <span className="live-dot" aria-hidden /> Recruiting now
          </h2>
          <ul className="mt-3">
            {recruiting.map((r) => {
              const p = r.postings.find((x) => x.status === "open") ?? r.postings[0];
              const d = p?.deadline ? daysUntil(p.deadline, today) : null;
              return (
                <li key={r.org.id} className="flex min-h-11 items-center justify-between gap-3 border-b border-rule">
                  <Link href={`/exits/${r.org.slug}`} className="min-w-0 truncate no-underline hover:text-accent-ink hover:underline">{r.org.name}</Link>
                  <span className={`chip shrink-0 ${p?.status === "open" ? (d !== null && d <= 3 ? "chip-alert" : "chip-open") : p?.status === "expected" ? "chip-expected" : "chip-closed"}`}>
                    {p?.status === "open" ? (p.deadline ? `Closes ${shortDate(p.deadline)}` : "Open") : p?.status === "expected" ? "Expected" : p ? "Closed" : "Tracked"}
                  </span>
                </li>
              );
            })}
            {recruiting.length === 0 ? <li className="py-3 text-ink-2">Firms appear as they open for summer {cycle}.</li> : null}
          </ul>
          <Link href="/live" className="mt-3 inline-block text-sm font-semibold text-accent-ink underline">All firms, alerts and timelines</Link>
        </section>
        <section className="border-t-2 border-ink pt-3">
          <h2 className="text-2xl">Exits by firm</h2>
          <ul className="mt-3">
            {firms.map((f) => (
              <li key={f.slug} className="border-b border-rule">
                <Link href={`/exits/${f.slug}`} className="flex min-h-11 items-center no-underline hover:text-accent-ink hover:underline">{f.name}</Link>
              </li>
            ))}
          </ul>
        </section>
        <section className="border-t-2 border-ink pt-3">
          <h2 className="text-2xl">When Plan A didn&apos;t work</h2>
          <ul className="mt-3">
            {planB.slice(0, 6).map((t) => (
              <li key={t.slug} className="border-b border-rule">
                <Link href={`/plan-b/${t.slug}`} className="flex min-h-11 items-center no-underline hover:text-accent-ink hover:underline">Didn&apos;t get {t.name}</Link>
              </li>
            ))}
            {planB.length === 0 ? <li className="py-3 text-ink-2">Pages appear as paths come in.</li> : null}
          </ul>
        </section>
        <section className="border-t-2 border-ink pt-3">
          <h2 className="text-2xl">Most-mapped schools</h2>
          <ol className="mt-3">
            {leaders.map((s) => (
              <li key={s.slug} className="flex items-baseline justify-between gap-4 border-b border-rule">
                <Link href={`/schools/${s.slug}`} className="flex min-h-11 items-center no-underline hover:text-accent-ink hover:underline">{s.name}</Link>
                <span className="tabular shrink-0 text-sm text-ink-2">{s.paths.status === "ok" ? s.paths.band.replace("-", "–") : ""}</span>
              </li>
            ))}
            {leaders.length === 0 ? <li className="py-3 text-ink-2">No school has five verified paths yet. <Link href="/schools" className="underline">Find yours</Link>.</li> : null}
          </ol>
        </section>
      </div>

      <section className="grid gap-x-14 gap-y-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div>
          <h2 className="section-head">Why you can trust the numbers</h2>
          <p className="mt-3 text-ink-2">Every table carries the same notes. They are the privacy rules, and they are why a figure can be trusted without exposing anyone.</p>
        </div>
        <ol className="space-y-4 border-t-2 border-ink pt-4">
          {[
            ["Five verified people or more.", "A figure appears only once five people with confirmed records stand behind it, and counts are ranges (5–9, 10–19, 20–49, 50+)."],
            ["Honest about uncertainty.", "Key shares come with a likely range, and thin data says “Not enough data yet” instead of guessing. Nothing is invented."],
            ["Labeled, always.", "Observed data, self-reported answers, statistical estimates and AI suggestions are marked as what they are."],
          ].map(([t, d], i) => (
            <li key={t} className="grid grid-cols-[1.5rem_1fr] gap-x-2">
              <span className="font-semibold text-accent">{i + 1}</span>
              <p>
                <strong className="font-semibold">{t}</strong> {d}{" "}
                {i === 2 ? (
                  <Link href="/privacy" className="underline">
                    All the rules
                  </Link>
                ) : null}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-y-2 border-ink py-8 sm:flex sm:items-center sm:justify-between sm:gap-10">
        <div className="max-w-2xl">
          <h2 className="text-3xl">Add your path, help the next person</h2>
          <p className="mt-2 text-ink-2">What you tried for, how it went and where you went next. Partial is fine, about three minutes, anonymous. It unlocks every full table for 30 days.</p>
        </div>
        <Link href="/submit" className="btn mt-5 sm:mt-0 sm:shrink-0">
          Add your path
        </Link>
      </section>
    </div>
  );
}
