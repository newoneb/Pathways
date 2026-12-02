// Plain-English privacy explainer (spec §14.8). It's a trust feature, so it's written to be read.
// Notes 1–3 are the footnotes every table on the site points to (DESIGN.md).
import Link from "next/link";
import { PageHead } from "@/components/ExitsView";

export const metadata = { title: "How we protect you", description: "The privacy rules every number on Exits follows, in plain English." };

const NOTES: [string, string][] = [
  [
    "Verified paths only, five people or more.",
    "We never show a number about fewer than 5 verified people; when a group is smaller you'll see “Not enough data yet” instead. Submissions confirmed through their own email link count fully. Unverified ones count a quarter as much and never unlock a number on their own. Counts are shown as ranges: 5–9, 10–19, 20–49, 50+.",
  ],
  [
    "Rounded shares, no backing numbers out.",
    "Percentages are rounded to 5%, so two pages that differ by one person look the same. If hiding one small group would still let someone work it out from a total, we hide a second group too, and repeat until nothing can be worked out.",
  ],
  [
    "Small firms blend in.",
    "A firm or group with fewer than 15 verified paths is never shown on its own. Its people count only toward its category, for example “Private equity firm”.",
  ],
];

const RULES: [string, string][] = [
  ["No individual paths, ever.", "No page shows a single person's path. Pages show aggregates only."],
  ["Bands, not details.", "GPA is stored only as a band, never the exact number. Jobs are stored by year, never by exact date. Nothing you type freely appears on a public page."],
  ["Your data, your call.", "You can delete your account and everything you submitted in one click from your account page. The numbers are recalculated right after."],
  ["Age rules.", "Anyone can browse. Accounts require being 13 or older. Adding a path requires being 18 or older, or currently enrolled in college."],
  [
    "No scraping.",
    "We don't scrape LinkedIn or any site. Paths come from people who choose to share, plus clearly labeled U.S. Census data. Firm and school names come from public directories (SEC EDGAR, FDIC, NCES IPEDS) and an open list of universities.",
  ],
];

export default function PrivacyPage() {
  return (
    <article>
      <PageHead title="How we protect you">
        <p className="standfirst mt-4">
          Exits only works if you can trust it with what happened when Plan A didn&apos;t work out. These are the rules every number on this site follows. They&apos;re
          enforced in code and tested automatically.
        </p>
      </PageHead>

      <section className="mt-12 max-w-3xl">
        <h2 className="section-head">The notes under every table</h2>
        <ol className="mt-2">
          {NOTES.map(([title, body], i) => (
            <li key={title} id={`note-${i + 1}`} className="grid scroll-mt-6 grid-cols-[2rem_1fr] gap-x-3 border-b border-rule py-5 target:bg-accent-tint">
              <span className="font-serif text-2xl font-semibold leading-none text-accent">{i + 1}</span>
              <div>
                <h3 className="text-lg">{title}</h3>
                <p className="mt-1 max-w-[65ch]">{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-12 max-w-3xl">
        <h2 className="section-head">Everything else</h2>
        <dl className="mt-2">
          {RULES.map(([title, body]) => (
            <div key={title} className="border-b border-rule py-4">
              <dt className="font-semibold">{title}</dt>
              <dd className="mt-1 max-w-[65ch] text-ink-2">{body}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-8">
          Questions, or a deletion request we should know about? Use your{" "}
          <Link href="/account" className="font-semibold text-accent-ink underline">
            account page
          </Link>
          .
        </p>
      </section>
    </article>
  );
}
