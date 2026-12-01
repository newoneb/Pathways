// Plain-English privacy explainer (spec §14.8). It's a trust feature, so it's written to be read.
import Link from "next/link";

export const metadata = { title: "How we protect you", description: "The privacy rules every number on Exits follows, in plain English." };

const RULES: [string, string][] = [
  ["Only groups of 5 or more.", "We never show a number about fewer than 5 verified people. When a group is smaller, you'll see “Not enough data yet” instead."],
  ["No backing numbers out.", "If hiding one small group would still let someone work it out from a total, we hide a second group too. We repeat that until nothing can be worked out."],
  ["Rounded, never exact.", "Public pages show counts as ranges (5–9, 10–19, 20–49, 50+) and percentages rounded to 5%. Two pages that differ by one person look the same."],
  ["Small firms blend in.", "A firm or group with fewer than 15 verified paths is never shown on its own. Its people count only toward its category (for example, “Private equity firm”)."],
  ["No individual paths, ever.", "No page shows a single person's path. Pages show aggregates only."],
  ["Bands, not details.", "GPA is stored only as a band, never the exact number. Jobs are stored by year, never by exact date. Nothing you type freely appears on a public page."],
  ["Verified people count.", "Submissions from a verified .edu or work email count fully. Unverified ones count a quarter as much and never unlock a number on their own."],
  ["Your data, your call.", "You can delete your account and everything you submitted in one click from your account page. The numbers are recalculated right after."],
  ["Age rules.", "Anyone can browse. Accounts require being 13 or older. Adding a path requires being 18 or older, or currently enrolled in college."],
  ["No scraping.", "We don't scrape LinkedIn or any site. Our data comes from people who choose to share, plus clearly labeled public U.S. Census data."],
];

export default function PrivacyPage() {
  return (
    <article className="max-w-2xl">
      <h1 className="text-4xl font-semibold">How we protect you</h1>
      <p className="mt-3 text-lg text-muted">
        Exits only works if you can trust it with what happened when Plan A didn&apos;t work out. These are the rules every number on this site follows. They&apos;re
        enforced in code and tested automatically.
      </p>
      <ol className="mt-8 space-y-5">
        {RULES.map(([title, body], i) => (
          <li key={title} className="flex gap-4">
            <span className="font-serif text-2xl text-accent">{i + 1}</span>
            <div>
              <h2 className="text-lg font-semibold">{title}</h2>
              <p className="mt-1 text-sm leading-relaxed">{body}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-10 text-sm">
        Questions or a deletion request we should know about? Use your <Link href="/account" className="text-accent underline">account page</Link>.
      </p>
    </article>
  );
}
