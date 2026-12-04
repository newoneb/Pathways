// Offer and career comparison (brief §2): side by side, what tended to happen after each option.
import { DecisionPrompt } from "@/components/DecisionPrompt";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { CompareForm } from "@/components/CompareForm";
import { CopyLink } from "@/components/CopyLink";
import { BAND_TEXT, Ref } from "@/components/Distribution";
import { PageHead } from "@/components/ExitsView";
import { Breakdown, DemoBanner, Section, Tag } from "@/components/Insight";
import { SaveLink } from "@/components/SaveLink";
import { loadCohort, type BandStat, type NumStat, type Rate } from "@/lib/cohort";
import { compareHref, compareOptions, optionTitle, parseOptions, resolveOptions, type OptionStats } from "@/lib/compare";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/env";
import { countEvent } from "@/lib/events";
import { trackOptions } from "@/lib/queries";
import { currentUserId, hasFullAccess } from "@/lib/session";
import { withVia } from "@/lib/via";

export const dynamic = "force-dynamic";
type SP = { c?: string; goal?: string };
const dash = (v: string) => v.replace(/(\d)-(\d)/g, "$1–$2");

async function load(sp: SP) {
  const db = await getDb();
  const cohort = await loadCohort(db);
  const tracks = await trackOptions(db);
  const keys = parseOptions(sp.c);
  const options = await resolveOptions(db, cohort, keys);
  const goalTrack = tracks.find((t) => t.slug === sp.goal) ?? null;
  const { tracks: tmap } = cohort;
  const goal = goalTrack ? { name: goalTrack.name, targetFamily: tmap.get(goalTrack.id)?.targetFamily ?? null } : null;
  return { db, cohort, tracks, keys, options, goal, goalTrack };
}

export async function generateMetadata({ searchParams }: { searchParams: Promise<SP> }): Promise<Metadata> {
  const { options, goal } = await load(await searchParams);
  if (options.length < 2) return { title: "Compare offers and career options", description: "Compare employers, roles and industries by what actually happened next: exits, pay, hours, promotions, satisfaction and how often people reached their goal." };
  const title = `${optionTitle(options)}: what happened next`;
  return { title, description: `Exit opportunities, pay progression, hours, promotion timing and satisfaction, side by side${goal ? `, for people aiming at ${goal.name}` : ""}. From real, privacy-protected career paths.` };
}

const show = (s: BandStat, fmt = dash) => (s.status === "ok" ? fmt(s.median) : null);
const num = (s: NumStat, unit: string) => (s.status === "ok" ? `${s.value} ${unit}${s.value === 1 ? "" : "s"}` : null);
const pct = (r: Rate | null) => (r && r.status === "ok" ? `${r.pct}%` : null);
const range = (r: Rate | null) => (r && r.status === "ok" ? `${r.lo}–${r.hi}%` : null);

type MetricRow = { label: ReactNode; tag?: "self" | "estimate"; values: (string | null)[]; notes?: (string | null)[] };

export default async function ComparePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { db, cohort, tracks, keys, options, goal, goalTrack } = await load(sp);
  const ready = options.length >= 2;
  const stats: OptionStats[] = ready ? compareOptions(cohort, options, goal) : [];
  if (ready) await countEvent(db, "compare_run");
  const full = await hasFullAccess();
  const signedIn = Boolean(await currentUserId());
  const href = compareHref(keys, goalTrack?.slug ?? null);

  const rows: MetricRow[] = ready
    ? [
        { label: <>Verified people who held it<Ref n={1} /></>, values: stats.map((s) => (s.reliability.status === "ok" ? BAND_TEXT[s.reliability.band!] : null)) },
        { label: "Years before moving on (median)", values: stats.map((s) => num(s.yearsBeforeMoving, "year")) },
        { label: "Moved to a different industry next", tag: "estimate", values: stats.map((s) => pct(s.switchedIndustry)), notes: stats.map((s) => range(s.switchedIndustry)) },
        ...(goal?.targetFamily ? [{ label: `Later reached ${goal.name}`, tag: "estimate" as const, values: stats.map((s) => pct(s.reachedGoal)), notes: stats.map((s) => range(s.reachedGoal)) }] : []),
        { label: "Pay band at the start (median)", tag: "self", values: stats.map((s) => show(s.payStart)) },
        { label: "Pay band three years in (median)", tag: "self", values: stats.map((s) => show(s.payThreeYears)) },
        { label: "Weekly hours (median)", tag: "self", values: stats.map((s) => show(s.hours)) },
        { label: "Years to first promotion (median)", values: stats.map((s) => num(s.promotionYears, "year")) },
        { label: "Satisfaction (median, of 5)", tag: "self", values: stats.map((s) => (s.satisfaction.status === "ok" ? `${s.satisfaction.value}` : null)) },
        { label: "Would choose it again", tag: "self", values: stats.map((s) => pct(s.chooseAgain)), notes: stats.map((s) => range(s.chooseAgain)) },
        { label: "Changed city at their next move", tag: "estimate", values: stats.map((s) => pct(s.movedCity)), notes: stats.map((s) => range(s.movedCity)) },
        { label: "Accepted, of people offered it", tag: "estimate", values: stats.map((s) => pct(s.acceptRate)), notes: stats.map((s) => range(s.acceptRate)) },
      ]
    : [];

  return (
    <div>
      <PageHead title={ready ? optionTitle(options) : "Compare offers and options"}>
        <p className="standfirst mt-4">
          {ready
            ? `What happened next for the people who took each path${goal ? `, measured against your goal: ${goal.name}` : ""}.`
            : "Choosing between offers, roles or industries? See what actually happened to the people who took each one: where they went next, how fast, what they earned, the hours, and whether they'd do it again."}
        </p>
      </PageHead>

      <div className="mt-10 grid gap-x-14 gap-y-12 lg:grid-cols-[21rem_minmax(0,1fr)]">
        <div className={ready ? "order-last lg:order-none" : undefined}>
          <CompareForm initial={options.map((o) => ({ key: o.key, label: o.rolledUpFrom ?? o.label }))} goal={goalTrack?.slug ?? ""} tracks={tracks} />
        </div>
        <div className="min-w-0 space-y-12">
          {!ready ? (
            <div className="space-y-4">
              <div className="empty">Add at least two options to compare.</div>
              <p className="font-semibold">Try one of these</p>
              <ul className="flex flex-wrap gap-2">
                {[
                  ["Bank vs consulting", "type:bank,type:consulting", "private-equity"],
                  ["Big Tech vs startup", "type:corp,type:startup", ""],
                  ["Banking vs Big 4", "role:investment-banking-analyst,role:transaction-advisory-associate", "private-equity"],
                ].map(([label, c, g]) => (
                  <li key={label}>
                    <Link className="seg inline-block no-underline" href={`/compare?c=${c}${g ? `&goal=${g}` : ""}`}>
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {ready ? <DemoBanner show={cohort.demo} /> : null}

          {ready ? (
            <Section title="Side by side" tag="observed">
              {options.some((o) => o.rolledUpFrom) ? (
                <p className="note">
                  {options.filter((o) => o.rolledUpFrom).map((o) => o.rolledUpFrom).join(", ")} {options.filter((o) => o.rolledUpFrom).length === 1 ? "has" : "have"} fewer than 15 verified paths, so {options.filter((o) => o.rolledUpFrom).length === 1 ? "it is" : "they are"} shown with the whole industry. That keeps any one person from being identifiable.
                  <Ref n={3} />
                </p>
              ) : null}
              {/* Wide screens: one table. Phones: one block per option. */}
              <div className="hidden overflow-x-auto md:block">
                <table className="league">
                  <caption className="sr-only">Comparison of {optionTitle(options)}</caption>
                  <thead>
                    <tr>
                      <th scope="col">
                        <span className="sr-only">Measure</span>
                      </th>
                      {options.map((o) => (
                        <th key={o.key} scope="col" className="num !text-left">
                          <span className="block font-semibold text-ink">{o.label}</span>
                          <span className="block text-xs font-normal normal-case">{o.sub}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={i}>
                        <th scope="row" className="py-3 pr-4 text-left text-sm font-normal text-ink-2">
                          {r.label} {r.tag ? <Tag kind={r.tag} /> : null}
                        </th>
                        {r.values.map((v, j) => (
                          <td key={j} className="tabular py-3 align-top">
                            {v ? <span className="font-display text-lg font-semibold">{v}</span> : <span className="text-sm text-ink-2">Not enough data</span>}
                            {v && r.notes?.[j] ? <span className="note block">likely {r.notes[j]}</span> : null}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="space-y-8 md:hidden">
                {options.map((o, j) => (
                  <div key={o.key}>
                    <h3 className="border-t-2 border-ink pt-2 font-sans text-lg font-semibold">{o.label}</h3>
                    <p className="note">{o.sub}</p>
                    <dl>
                      {rows.map((r, i) => (
                        <div key={i} className="flex items-baseline justify-between gap-4 border-b border-rule py-2">
                          <dt className="text-sm text-ink-2">{r.label}</dt>
                          <dd className="tabular text-right">{r.values[j] ? <span className="font-semibold">{r.values[j]}</span> : <span className="text-sm text-ink-2">Not enough data</span>}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
              </div>
              <p className="note">
                &ldquo;Likely&rdquo; ranges are 90% intervals<Ref n={2} />. Every cell needs at least five verified people<Ref n={1} />; blank cells aren&apos;t zero, just too thin to show.
              </p>
            </Section>
          ) : null}

          {ready
            ? stats.map((s) => (
                <Section key={s.option.key} title={`After ${s.option.label}`} tag="observed">
                  <h3 className="font-sans text-base font-semibold">Where people went next</h3>
                  <Breakdown dist={s.exits} limit={full ? undefined : 3} head="Next role" />
                  <h3 className="pt-2 font-sans text-base font-semibold">Next employers</h3>
                  <Breakdown dist={s.exitEmployers} limit={full ? undefined : 3} head="Employer" />
                  {s.acceptReasons.status === "ok" || s.declineReasons.status === "ok" ? (
                    <div className="grid gap-8 xl:grid-cols-2">
                      {s.acceptReasons.status === "ok" ? (
                        <div>
                          <h3 className="font-sans text-base font-semibold">Why people accepted it</h3>
                          <Breakdown dist={s.acceptReasons} head="Reason" otherLabel="Other reasons, combined" />
                        </div>
                      ) : null}
                      {s.declineReasons.status === "ok" ? (
                        <div>
                          <h3 className="font-sans text-base font-semibold">Why people turned it down</h3>
                          <Breakdown dist={s.declineReasons} head="Reason" otherLabel="Other reasons, combined" />
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </Section>
              ))
            : null}

          {ready ? (
            <Section title="Share or save this comparison">
              <div className="max-w-xl">
                <CopyLink url={withVia(`${siteUrl()}${href}`, "compare")} label="Copy comparison link" />
              </div>
              {signedIn ? <SaveLink kind="compare" title={optionTitle(options)} path={href} /> : null}
              <p className="text-ink-2">
                Deciding between offers right now?{" "}
                <Link href="/submit" className="font-semibold text-accent-ink underline">
                  Add the offers you got and why you chose
                </Link>
                . It takes two minutes and makes this comparison better for the next person.
              </p>
            </Section>
          ) : null}
        </div>
      </div>
      {ready ? <DecisionPrompt page="compare" /> : null}
    </div>
  );
}
