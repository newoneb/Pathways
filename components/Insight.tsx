// Building blocks for cohort insights. Every number on screen says what kind of claim it is (brief §12):
// observed aggregates, statistical estimates, AI suggestions, or demo data, never mixed up.
import Link from "next/link";
import type { ReactNode } from "react";
import type { Rate, Reliability } from "@/lib/cohort";
import type { SafeDistribution } from "@/lib/privacy";
import { BAND_TEXT, Distribution, Ref, Suppressed } from "./Distribution";

export type TagKind = "observed" | "self" | "verified" | "estimate" | "ai" | "demo" | "guide";
const TAG_TEXT: Record<TagKind, string> = {
  observed: "Observed data",
  self: "Self-reported",
  verified: "Verified",
  estimate: "Statistical estimate",
  ai: "AI suggestion",
  demo: "Demo data",
  guide: "General guide",
};
const TAG_CLASS: Record<TagKind, string> = { observed: "tag-observed", self: "", verified: "tag-observed", estimate: "tag-estimate", ai: "tag-ai", demo: "tag-demo", guide: "" };

export function Tag({ kind, children }: { kind: TagKind; children?: ReactNode }) {
  return (
    <a href={`/privacy#labels`} className={`tag no-underline ${TAG_CLASS[kind]}`} title="What this label means">
      {children ?? TAG_TEXT[kind]}
    </a>
  );
}

export function DemoBanner({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <p className="border border-alert bg-alert-tint p-3 text-sm text-alert" role="note">
      <strong>Demo data.</strong> These numbers come from generated test profiles so every feature can be tried. They are not real people, and the live site never shows them.
    </p>
  );
}

export function Section({ title, tag, children, id, lede }: { title: string; tag?: TagKind; children: ReactNode; id?: string; lede?: ReactNode }) {
  return (
    <section id={id} className="space-y-4">
      <h2 className="section-head flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span>{title}</span>
        {tag ? <Tag kind={tag} /> : null}
      </h2>
      {lede ? <p className="max-w-[65ch] text-ink-2">{lede}</p> : null}
      {children}
    </section>
  );
}

/** A privacy-checked breakdown whose keys are already readable labels. */
export function Breakdown({ dist, limit, caption, lockedHref, head, otherLabel = "Everything else (each fewer than five people)" }: { dist: SafeDistribution; limit?: number; caption?: string; lockedHref?: string; head?: string; otherLabel?: string }) {
  if (dist.status !== "ok") return <Suppressed message={dist.message} />;
  return <Distribution dist={{ ...dist, items: dist.items.map((i) => ({ ...i, label: i.key })) }} limit={limit} caption={caption} lockedHref={lockedHref} head={head} otherLabel={otherLabel} />;
}

/** One share with its 90% range, e.g. "45%  (35–55%)". */
export function RateFigure({ rate, label, small }: { rate: Rate; label: string; small?: boolean }) {
  return (
    <div className="border-t border-rule pt-3">
      <p className="text-sm text-ink-2">{label}</p>
      {rate.status === "ok" ? (
        <>
          <p className={small ? "mt-1 font-display text-2xl font-semibold tabular" : "figure mt-1"}>{rate.pct}%</p>
          <p className="note mt-1">
            Likely range {rate.lo}–{rate.hi}%
            <Ref n={2} /> · {BAND_TEXT[rate.band]}
            <Ref n={1} />
          </p>
        </>
      ) : (
        <p className="mt-1 text-sm text-ink-2">Not enough data yet</p>
      )}
    </div>
  );
}

export function Fact({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-rule py-2.5">
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd className="tabular text-right">
        <span className="font-display text-xl font-semibold">{value}</span>
        {note ? <span className="note block">{note}</span> : null}
      </dd>
    </div>
  );
}

export function ReliabilityLine({ r, what = "people" }: { r: Reliability; what?: string }) {
  if (r.status !== "ok") return null;
  const level = { low: "Low: treat as a rough signal", moderate: "Moderate", good: "Good" }[r.level!];
  return (
    <p className="note">
      Based on {BAND_TEXT[r.band!].replace("people", what)} with verified records
      <Ref n={1} />. {r.verifiedPct}% verified{r.founderPct ? `, ${r.founderPct}% entered by the Aheadways team with consent` : ""}. Reliability: {level}.{" "}
      <Link href="/privacy#method">How this is calculated</Link>
    </p>
  );
}

export function NotEnough({ children, cta = "Add your path", href = "/submit" }: { children: ReactNode; cta?: string; href?: string }) {
  return (
    <div className="empty space-y-2">
      <div>{children}</div>
      <Link href={href} className="font-semibold text-accent-ink underline">
        {cta}
      </Link>
    </div>
  );
}
