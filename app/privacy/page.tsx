// Plain-English privacy explainer (spec §14.8). It's a trust feature, so it's written to be read.
// Notes 1–3 are the footnotes every table on the site points to (DESIGN.md).
import Link from "next/link";
import { PageHead } from "@/components/ExitsView";
import { Tag, type TagKind } from "@/components/Insight";

export const metadata = { title: "How we protect you", description: "The privacy rules every number on Aheadways follows, in plain English." };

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

const LABELS: [TagKind, string, string][] = [
  ["observed", "Observed data", "Counted from career paths people shared, after every rule on this page. Verified records count fully."],
  ["self", "Self-reported", "Something people told us about themselves, like pay bands or satisfaction, that we can't check. Still only shown as totals of five or more."],
  ["estimate", "Statistical estimate", "A share with a likely range, calculated from observed data. The range shows how sure the number is."],
  ["ai", "AI suggestion", "Text written by an AI model from coarse inputs. It can be wrong, and it never supplies a number."],
  ["guide", "General guide", "General advice that isn't drawn from Aheadways data."],
  ["demo", "Demo data", "Made-up profiles used to try features at full size. They count in the numbers only while the site is in demo mode, and then every page says so in a band at the top. They never come from or describe real people."],
];

const RULES: [string, string][] = [
  ["No individual paths, ever.", "No page shows a single person's path, offer, rejection or pay. Pages show aggregates only. The one exception is yours to make: a Recruiting Wrapped card shows only the numbers you tick, only if you create a link, and stops working the moment you take it down."],
  ["Bands, not details.", "GPA is stored only as a band, never the exact number. Jobs are stored by year. Your recruiting tracker keeps exact dates, but only you can see them; anything public (like when students applied) uses months, with the same five-person minimum. Nothing you type freely appears on a public page, and we never store the names of people you networked with."],
  ["Your data, your call.", "You can delete your account and everything attached to it (paths, tracker, check-ins, Wrapped cards) in one click from your account page. The numbers are recalculated right after."],
  ["Consent for every record.", "Every path records how it was shared. Sometimes the Aheadways team enters a career history someone told us directly; that only happens with their agreement, which we record, and those records follow exactly the same rules. Reminder emails are opt-in and you can turn them off any time."],
  ["Numbers change in batches.", "Public figures are rebuilt from an anonymous snapshot about once an hour, never the instant someone submits, so nobody can spot their friend by watching a number move."],
  ["AI, carefully.", "Plan B Radar can show suggestions written by an AI model. It only ever sees coarse inputs (your goal, result, GPA band, school group and interests), never your email, school name or history, and it never produces the numbers. Its text is always labeled."],
  ["Which link brought you, and nothing more.", "Some links carry a short tag naming where they were posted, such as a club invite, a QR sticker or a shared report. If you arrive through one, a cookie keeps just that tag for 30 days, and if you add your path in that time, the tag is stored with it so we can count which outreach works. Opening a link from this site never tags you, and nothing else about your visit is recorded with it."],
  ["Age rules.", "Anyone can browse. Accounts require being 13 or older. Adding a path requires being 18 or older, or currently enrolled in college."],
  [
    "No scraping.",
    "We don't scrape LinkedIn or any site. Paths come from people who choose to share, plus clearly labeled U.S. Census data. Firm and school names come from public directories (SEC EDGAR, FDIC, NCES IPEDS, CMS hospital data) and an open list of universities; job titles from the U.S. Labor Department's O*NET® database. Internship openings on the live board come from employers' own public job-board feeds and an open community list, and every link goes to the employer's own page.",
  ],
];

export default function PrivacyPage() {
  return (
    <article>
      <PageHead title="How we protect you">
        <p className="standfirst mt-4">
          Aheadways only works if you can trust it with what happened when Plan A didn&apos;t work out. These are the rules every number on this site follows. They&apos;re
          enforced in code and tested automatically.
        </p>
      </PageHead>

      <section className="mt-12 max-w-3xl">
        <h2 className="section-head">The notes under every table</h2>
        <ol className="mt-2">
          {NOTES.map(([title, body], i) => (
            <li key={title} id={`note-${i + 1}`} className="grid scroll-mt-6 grid-cols-[2rem_1fr] gap-x-3 border-b border-rule py-5 target:bg-accent-tint">
              <span className="font-display text-2xl font-semibold leading-none text-accent">{i + 1}</span>
              <div>
                <h3 className="text-lg">{title}</h3>
                <p className="mt-1 max-w-[65ch]">{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section id="labels" className="mt-12 max-w-3xl scroll-mt-6">
        <h2 className="section-head">What the labels mean</h2>
        <dl className="mt-2">
          {LABELS.map(([kind, title, body]) => (
            <div key={title} className="border-b border-rule py-4">
              <dt><Tag kind={kind}>{title}</Tag></dt>
              <dd className="mt-2 max-w-[65ch] text-ink-2">{body}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section id="method" className="mt-12 max-w-3xl scroll-mt-6">
        <h2 className="section-head">How the numbers are calculated</h2>
        <div className="mt-3 max-w-[65ch] space-y-3 text-ink-2">
          <p>A share like &ldquo;35% became analysts&rdquo; is the weighted share of people in the group: verified records count 1, unverified ones 0.25. It&apos;s rounded to 5%.</p>
          <p>Where a single share matters most, we also show a likely range (a 90% interval). With 8 people, 50% could easily be 25% or 75%; with 200 people the range is tight. Wide ranges mean &ldquo;read with care&rdquo;.</p>
          <p>Reliability is &ldquo;low&rdquo; under 20 verified people, &ldquo;moderate&rdquo; under 50 and &ldquo;good&rdquo; from 50. People choose to contribute, so a group is never a random sample of everyone like them; we say so on every report.</p>
          <p>We never calculate a personal probability for you when the data is too thin. You&apos;ll see &ldquo;Not enough data yet&rdquo; instead.</p>
        </div>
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
