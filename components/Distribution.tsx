// Privacy-checked breakdowns as a league table: rank, destination, share bar, share, people band.
// Notes underneath carry the privacy rules as footnotes (DESIGN.md). Server component: no chart JS.
import Link from "next/link";
import type { ReactNode } from "react";
import type { LabeledDistribution } from "@/lib/queries";

export const BAND_TEXT: Record<string, string> = { "5-9": "5–9 people", "10-19": "10–19 people", "20-49": "20–49 people", "50+": "50+ people" };

/** Superscript marker linking to a note on /privacy. */
export function Ref({ n }: { n: 1 | 2 | 3 }) {
  return (
    <a href={`/privacy#note-${n}`} className="ref" aria-label={`Note ${n}`}>
      {n}
    </a>
  );
}

export function Suppressed({ message }: { message: string }) {
  return (
    <div className="empty">
      {message}{" "}
      <Link href="/submit" className="font-semibold text-accent-ink underline">
        Add your path
      </Link>
    </div>
  );
}

type Row = { key: string; label: ReactNode; pct: number; band?: string };

/** The table itself, reused by Census panels (tone "census", no people column). */
export function LeagueTable({ rows, tone = "accent", caption, showPeople = true, head = "Destination" }: { rows: Row[]; tone?: "accent" | "census"; caption?: string; showPeople?: boolean; head?: string }) {
  return (
    <table className="league">
      {caption ? <caption className="sr-only">{caption}</caption> : null}
      <thead>
        <tr>
          <th scope="col" className="rank">
            <span className="sr-only">Rank</span>
          </th>
          <th scope="col">{head}</th>
          <th scope="col" className="num">
            Share
          </th>
          {showPeople ? (
            <th scope="col" className="num hidden sm:table-cell">
              People
            </th>
          ) : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.key}>
            <td className="rank tabular text-sm">{i + 1}</td>
            <td>
              <span className="font-medium">{r.label}</span>
              <div className={`bar${tone === "census" ? " census" : ""}`} aria-hidden>
                <span style={{ width: `${Math.max(2, r.pct)}%`, ["--i" as string]: i }} />
              </div>
              {showPeople && r.band ? <span className="mt-1 block text-xs text-ink-2 sm:hidden">{BAND_TEXT[r.band]}</span> : null}
            </td>
            <td className="num font-semibold">{r.pct}%</td>
            {showPeople ? <td className="num hidden text-sm text-ink-2 sm:table-cell">{r.band ? BAND_TEXT[r.band] : ""}</td> : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Distribution({
  dist,
  limit,
  lockedHref = "/submit",
  caption,
  head,
  otherLabel = "Everything else (each fewer than five people)",
}: {
  dist: LabeledDistribution;
  head?: string;
  otherLabel?: string;
  limit?: number; // free view: only the top N (spec F2)
  lockedHref?: string;
  caption?: string;
}) {
  if (dist.status !== "ok") return <Suppressed message={dist.message} />;
  const shown = limit ? dist.items.slice(0, limit) : dist.items;
  const hidden = dist.items.length - shown.length + (dist.other && limit ? 1 : 0);
  const rows: Row[] = shown.map((i) => ({ key: i.key, label: i.label, pct: i.pct, band: i.band }));
  if (!limit && dist.other) rows.push({ key: "__other", label: otherLabel, pct: dist.other.pct, band: dist.other.band });
  return (
    <div>
      <LeagueTable rows={rows} caption={caption} head={head} />
      {limit && hidden > 0 ? (
        <p className="lock mt-4">
          {hidden} more {hidden === 1 ? "row is" : "rows are"} hidden.{" "}
          <Link href={lockedHref} className="font-semibold text-accent-ink underline">
            Add your path (under 3 minutes) to unlock the full breakdown
          </Link>
          .
        </p>
      ) : null}
      <p className="note mt-3">
        Based on {BAND_TEXT[dist.total]} with verified paths
        <Ref n={1} />. {"multi" in dist && dist.multi ? "Shares are of people, and one person can appear in more than one row. " : ""}
        {shown.some((i) => "rollup" in i && i.rollup) ? "Broader rows such as “Finance” group destinations too rare to list on their own. " : ""}Shares are rounded to 5%
        <Ref n={2} />.
      </p>
    </div>
  );
}
