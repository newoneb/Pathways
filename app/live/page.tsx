// Live recruiting board (D-056): which firms are open, when they close, and what students tracking the same
// firms are hearing back. Student figures need five people and show months only.
import Link from "next/link";
import { PageHead } from "@/components/ExitsView";
import { alertOrgIds } from "@/lib/alerts";
import { BOARD_FIELDS, board, currentCycle, daysUntil, type BoardRow } from "@/lib/board";
import { getDb } from "@/lib/db";
import { trackedOrgIds } from "@/lib/tracker";
import { currentUserId } from "@/lib/session";
import { LIST_CREDIT } from "@/lib/watch";
import { alertAction, trackAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Live recruiting board: which firms are open, and who's hearing back",
  description: "Internships that are open now across banking, investing, consulting, tech, real estate, law, health and more, found automatically every hour, plus when students tracking the same firms heard back.",
};

const FIELDS: [string, string][] = BOARD_FIELDS.map((f) => [f.key, f.label]);
const PAGE = 60;
const BANDS: Record<string, string> = { "5-9": "5–9", "10-19": "10–19", "20-49": "20–49", "50+": "50+" };

function Status({ p, today }: { p: BoardRow["postings"][number]; today: string }) {
  if (p.status === "open") {
    const d = p.deadline ? daysUntil(p.deadline, today) : null;
    const when = p.deadline ? new Date(p.deadline + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : null;
    return (
      <span className={`chip ${d !== null && d <= 3 ? "chip-alert" : "chip-open"}`}>
        Open{when ? ` · closes ${when}` : ""}
        {d !== null && d <= 14 ? ` (${d === 0 ? "today" : d === 1 ? "tomorrow" : `${d} days`})` : ""}
      </span>
    );
  }
  if (p.status === "expected") {
    const when = p.opensOn ? new Date(p.opensOn + "T00:00:00Z").toLocaleDateString("en-US", { month: "long", timeZone: "UTC" }) : null;
    return <span className="chip chip-expected">Expected{when ? ` ${when}` : ""}</span>;
  }
  return <span className="chip chip-closed">Closed</span>;
}

export default async function LivePage({ searchParams }: { searchParams: Promise<{ field?: string; q?: string; cycle?: string; n?: string }> }) {
  const sp = await searchParams;
  const now = currentCycle();
  // Two summers recruit at once: banks fill the summer after next while tech fills next summer. Unless the visitor
  // picked one, the board opens on whichever has more firms open in this view, so it is never needlessly empty.
  const cycles = [now, now - 1];
  const asked = sp.cycle && cycles.includes(Number(sp.cycle)) ? Number(sp.cycle) : null;
  const field = FIELDS.some(([f]) => f === sp.field) ? (sp.field ?? "") : "";
  const q = (sp.q ?? "").slice(0, 60);
  const limit = Math.min(Math.max(Number(sp.n) || PAGE, PAGE), 600);
  const db = await getDb();
  const userId = await currentUserId().catch(() => null);
  const today = new Date().toISOString().slice(0, 10);
  const [boards, alerts] = await Promise.all([Promise.all(cycles.map((c) => board(db, c, { field, q, today }))), alertOrgIds(db, userId)]);
  const openFirms = boards.map((rows) => rows.filter((r) => r.postings.some((p) => p.status === "open")).length);
  const cycle = asked ?? (openFirms[1] > openFirms[0] ? cycles[1] : cycles[0]);
  const allRows = boards[cycles.indexOf(cycle)];
  const open = openFirms[cycles.indexOf(cycle)];
  const tracked = userId ? await trackedOrgIds(db, userId, cycle) : new Set<number>();
  const here = (o: Record<string, string>) => {
    const p = new URLSearchParams({ ...(field ? { field } : {}), ...(q ? { q } : {}), ...(asked ? { cycle: String(asked) } : {}), ...o });
    for (const [k, v] of [...p]) if (!v) p.delete(k);
    const s = p.toString();
    return s ? `/live?${s}` : "/live";
  };
  const back = here({});
  const other = cycles.find((c) => c !== cycle)!;
  const otherOpen = openFirms[cycles.indexOf(other)];
  const rows = allRows.slice(0, limit);

  return (
    <div>
      <PageHead title={`Summer ${cycle} recruiting, live`}>
        <p className="standfirst mt-4">
          Internships open now, found automatically every hour from employers&apos; job boards, plus what students tracking the same firms are hearing back: online tests, superdays, offers. Track a firm to add your own updates, or get an email when it opens.
        </p>
      </PageHead>

      <div className="mt-8 flex flex-wrap items-end gap-x-6 gap-y-3 border-t-2 border-ink pt-4">
        <form method="get" action="/live" className="flex min-w-0 basis-full gap-2 sm:basis-auto sm:flex-1">
          {field ? <input type="hidden" name="field" value={field} /> : null}
          {asked ? <input type="hidden" name="cycle" value={asked} /> : null}
          <label className="sr-only" htmlFor="board-q">Find a firm</label>
          <input id="board-q" name="q" defaultValue={q} placeholder="Find any firm, e.g. Evercore" className="field max-w-sm" />
          <button className="btn-quiet border border-rule no-underline">Search</button>
        </form>
        <nav aria-label="Recruiting cycle" className="flex gap-1">
          {cycles.map((c, i) => (
            <Link key={c} href={here({ cycle: String(c), n: "" })} className="seg no-underline" aria-pressed={c === cycle}>
              Summer {c} <span className="tabular text-xs opacity-75">· {openFirms[i].toLocaleString("en-US")} open</span>
            </Link>
          ))}
        </nav>
      </div>
      <nav aria-label="Field" className="mt-3 flex flex-wrap gap-1.5">
        {FIELDS.map(([f, label]) => (
          <Link key={f || "all"} href={here({ field: f })} className="seg !py-1 text-sm no-underline" aria-pressed={f === field}>
            {label}
          </Link>
        ))}
      </nav>

      <p className="note mt-4">
        {allRows.length ? `${allRows.length.toLocaleString("en-US")} ${allRows.length === 1 ? "firm" : "firms"}${open ? `, ${open.toLocaleString("en-US")} with internships open now` : ""}.` : ""} Openings are checked every hour. Student updates appear once five people report the same thing, by month.
      </p>

      {rows.length ? (
        <ul className="mt-3 border-t border-ink" data-testid="board">
          {rows.map((r) => {
            const posting = r.postings.find((p) => p.status === "open") ?? r.postings[0];
            const isTracked = tracked.has(r.org.id);
            const hasAlert = alerts.has(r.org.id);
            return (
              <li key={r.org.id} className="grid gap-x-6 gap-y-3 border-b border-rule py-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto]" data-testid="board-row">
                <div className="min-w-0">
                  <p className="text-lg font-semibold leading-snug">
                    <Link href={`/exits/${r.org.slug}`} className="no-underline hover:underline">{r.org.name}</Link>
                  </p>
                  {posting ? (
                    <ul className="mt-1 space-y-1 text-sm">
                      {(q ? r.postings : r.postings.slice(0, 3)).map((p) => (
                        <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <Status p={p} today={today} />
                          {p.url && p.status !== "closed" ? (
                            <a href={p.url} target="_blank" rel="noopener noreferrer" className="text-ink-2 underline decoration-rule underline-offset-2 hover:text-accent-ink">
                              {p.title}
                              <span className="sr-only"> (opens {r.org.name}&apos;s application page)</span>
                            </a>
                          ) : (
                            <span className="text-ink-2">{p.title}</span>
                          )}
                        </li>
                      ))}
                      {!q && r.postings.length > 3 ? (
                        <li>
                          <Link href={here({ q: r.org.name, n: "" })} className="text-ink-2 underline">+{r.postings.length - 3} more at {r.org.name}</Link>
                        </li>
                      ) : null}
                    </ul>
                  ) : (
                    <p className="mt-1 text-sm text-ink-2">{r.tracking ? "No opening listed yet: students are tracking it." : "No opening found yet. Get an email when it opens."}</p>
                  )}
                </div>
                <div className="min-w-0 text-sm">
                  {r.stages.length || r.tracking ? (
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                      {r.tracking ? (<><dt className="text-ink-2">Tracking</dt><dd className="tabular">{BANDS[r.tracking]} students</dd></>) : null}
                      {r.stages.map((s) => (
                        <div key={s.stage} className="contents">
                          <dt className="text-ink-2">{s.label}</dt>
                          <dd className="tabular">{BANDS[s.band]}{s.peakMonth ? <span className="text-ink-2"> · mostly {s.peakMonth}</span> : null}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p className="text-ink-2">Not enough student updates yet.</p>
                  )}
                </div>
                <div className="flex flex-wrap items-start gap-2 md:justify-end">
                  {posting?.url && posting.status !== "closed" && r.postings.filter((p) => p.status !== "closed").length === 1 ? (
                    <a href={posting.url} className="btn !min-h-9 !px-3 !py-1.5 text-sm" target="_blank" rel="noopener noreferrer">Apply<span className="sr-only"> at {r.org.name} (opens the firm&apos;s site)</span></a>
                  ) : null}
                  <form action={trackAction}>
                    <input type="hidden" name="org" value={r.org.id} />
                    <input type="hidden" name="cycle" value={cycle} />
                    <input type="hidden" name="back" value={back} />
                    <button className="btn-quiet !min-h-9 border border-rule text-sm no-underline" disabled={isTracked} aria-label={isTracked ? `Tracking ${r.org.name}` : `Track ${r.org.name}`}>
                      {isTracked ? "Tracking ✓" : "Track"}
                    </button>
                  </form>
                  <form action={alertAction}>
                    <input type="hidden" name="org" value={r.org.id} />
                    <input type="hidden" name="back" value={back} />
                    {hasAlert ? <input type="hidden" name="off" value="1" /> : null}
                    <button className="btn-quiet !min-h-9 border border-rule text-sm no-underline" aria-label={hasAlert ? `Stop alerts for ${r.org.name}` : `Email me about ${r.org.name}`}>
                      {hasAlert ? "Alerts on ✓" : "Alert me"}
                    </button>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      {allRows.length > rows.length ? (
        <p className="mt-4">
          <Link href={here({ n: String(limit + PAGE) })} className="btn-quiet border border-rule no-underline" scroll={false}>
            Show {Math.min(PAGE, allRows.length - rows.length)} more firms
          </Link>
        </p>
      ) : null}
      {rows.length ? null : (
        <div className="empty mt-6">
          {otherOpen ? (
            <p>
              Nothing open for summer {cycle} here yet.{" "}
              <Link href={here({ cycle: String(other), n: "" })} className="underline">Summer {other} has {otherOpen.toLocaleString("en-US")} {otherOpen === 1 ? "firm" : "firms"} open</Link>.
            </p>
          ) : q || field ? (
            <p>No firms match. <Link href="/live" className="underline">See all firms</Link>.</p>
          ) : (
            <p>Nothing found for summer {cycle} yet. Openings are checked every hour; track firms yourself in <Link href="/tracker" className="underline">your applications</Link> meanwhile.</p>
          )}
        </div>
      )}

      <p className="note mt-6 max-w-3xl">
        Where openings come from: employers&apos; public job boards (Greenhouse, Lever, Ashby, SmartRecruiters and Workable), checked hourly, and the{" "}
        <a href={LIST_CREDIT.url} className="underline" target="_blank" rel="noopener noreferrer">{LIST_CREDIT.name}</a>. Every link goes to the employer&apos;s own application page. Firms whose
        careers sites have no public feed are added by hand.
      </p>

      <section className="mt-12 grid gap-8 md:grid-cols-3">
        <div>
          <h2 className="section-head">Track a firm</h2>
          <p className="mt-2 text-ink-2">It goes into your applications. Move it along as you hear back, one tap per stage. Your dates stay private.</p>
        </div>
        <div>
          <h2 className="section-head">Get an email</h2>
          <p className="mt-2 text-ink-2">When a firm you follow opens, and three days before it closes. One email a day at most, one click to stop.</p>
        </div>
        <div>
          <h2 className="section-head">See what happens next</h2>
          <p className="mt-2 text-ink-2">Each firm&apos;s page shows where people went after, including <Link href="/plan-b" className="underline">when plan A didn&apos;t work</Link>.</p>
        </div>
      </section>
    </div>
  );
}
