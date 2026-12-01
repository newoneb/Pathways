// Renders a privacy-checked breakdown as labeled bars. Server component: no chart JavaScript ships.
import Link from "next/link";
import type { LabeledDistribution } from "@/lib/queries";

const BAND_TEXT: Record<string, string> = { "5-9": "5–9 people", "10-19": "10–19 people", "20-49": "20–49 people", "50+": "50+ people" };

export function Bar({ label, pct, sub, tone = "accent" }: { label: string; pct: number; sub?: string; tone?: "accent" | "warm" }) {
  return (
    <li className="py-2">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium">{label}</span>
        <span className="shrink-0 tabular-nums text-muted">{pct}%</span>
      </div>
      <div className="mt-1 h-2 w-full rounded-full bg-rule/60" aria-hidden>
        <div className={`h-2 rounded-full ${tone === "warm" ? "bg-warm" : "bg-accent"}`} style={{ width: `${Math.max(2, pct)}%` }} />
      </div>
      {sub ? <div className="mt-0.5 text-xs text-muted">{sub}</div> : null}
    </li>
  );
}

export function Suppressed({ message }: { message: string }) {
  return (
    <div className="rounded-lg border border-dashed border-rule bg-card p-4 text-sm text-muted">
      {message}{" "}
      <Link href="/submit" className="font-medium text-accent underline">
        Add your path
      </Link>
    </div>
  );
}

export function Distribution({
  dist,
  limit,
  lockedHref = "/submit",
  tone,
}: {
  dist: LabeledDistribution;
  limit?: number; // free view: show only the top N (spec F2)
  lockedHref?: string;
  tone?: "accent" | "warm";
}) {
  if (dist.status !== "ok") return <Suppressed message={dist.message} />;
  const shown = limit ? dist.items.slice(0, limit) : dist.items;
  const hidden = dist.items.length - shown.length + (dist.other && limit ? 1 : 0);
  return (
    <div>
      <ul className="divide-y divide-rule/70">
        {shown.map((i) => (
          <Bar key={i.key} label={i.label} pct={i.pct} sub={BAND_TEXT[i.band]} tone={tone} />
        ))}
        {!limit && dist.other ? <Bar label="Other paths (combined)" pct={dist.other.pct} sub={BAND_TEXT[dist.other.band]} tone={tone} /> : null}
      </ul>
      {limit && hidden > 0 ? (
        <p className="mt-3 rounded-lg bg-accent-soft p-3 text-sm">
          {hidden} more {hidden === 1 ? "destination is" : "destinations are"} hidden.{" "}
          <Link href={lockedHref} className="font-medium text-accent underline">
            Add your path (under 3 minutes) to unlock the full breakdown
          </Link>
          .
        </p>
      ) : null}
      <p className="mt-2 text-xs text-muted">Based on {BAND_TEXT[dist.total]} with verified paths. Shares are rounded to 5%.</p>
    </div>
  );
}
