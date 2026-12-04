// 90-day milestones (D-065): live numbers against the targets an investor set, plus decisions people say changed.
import { AdminNav, AdminOnly } from "@/components/AdminNav";
import { isAdmin } from "@/lib/admin";
import { getDb } from "@/lib/db";
import { ANSWERS, type Answer } from "@/lib/feedback";
import { milestones } from "@/lib/milestones";
import { currentUserId } from "@/lib/session";
import { AUTO_TAGS } from "@/lib/via";

export const dynamic = "force-dynamic";
export const metadata = { title: "Milestones", robots: { index: false } };

const fmt = (n: number) => n.toLocaleString("en-US");

export default async function MilestonesAdmin() {
  const db = await getDb();
  if (!(await isAdmin(db, await currentUserId()))) return <AdminOnly />;
  const { list, clubs, feedback, sources } = await milestones(db);
  return (
    <div className="space-y-10">
      <AdminNav current="/admin/milestones" />
      <header>
        <h1 className="headline">90-day milestones</h1>
        <p className="mt-2 max-w-3xl text-ink-2">Live counts against the targets from the investor conversation. Exact numbers, admin only.</p>
      </header>

      <ol className="grid gap-x-10 gap-y-8 md:grid-cols-2" data-testid="milestones">
        {list.map((m) => {
          const pct = Math.min(100, Math.round((100 * m.value) / m.target));
          return (
            <li key={m.key} className="border-t-2 border-ink pt-3">
              <div className="flex items-baseline justify-between gap-4">
                <h2 className="font-sans text-base font-semibold">{m.label}</h2>
                <span className="text-sm text-ink-2">Target {m.unit === "pct" ? `${m.target}%+` : `${fmt(m.target)}+`}</span>
              </div>
              <p className="figure mt-1 tabular">{m.unit === "pct" ? `${m.value}%` : fmt(m.value)}</p>
              <div className="mt-2 h-2 bg-rule" aria-hidden>
                <div className={`h-2 ${pct >= 100 ? "bg-accent" : "bg-ink"}`} style={{ width: `${Math.max(1, pct)}%` }} />
              </div>
              <p className="note mt-2">{m.detail}</p>
            </li>
          );
        })}
      </ol>

      <section className="space-y-3" data-testid="sources">
        <h2 className="section-head">Where contributors came from</h2>
        <p className="max-w-3xl text-ink-2">
          Verified contributors by the tagged link that first brought them (a tag counts when the path is added within 30 days of the visit). To tag a link you post, add{" "}
          <code>?via=</code> and a short word: <code>reddit</code>, <code>wso</code>, <code>qr</code>, <code>press</code>, <code>tiktok</code>,{" "}
          <code>instagram</code>, <code>linkedin</code>, or one of your own. The site tags its own links ({AUTO_TAGS.join(", ")}).
        </p>
        {sources.length ? (
          <table className="league max-w-3xl">
            <thead>
              <tr>
                <th scope="col">First tagged link</th>
                <th scope="col" className="num">Contributors</th>
                <th scope="col" className="num">This week</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => (
                <tr key={s.tag ?? "none"}>
                  <th scope="row">{s.label}{s.tag ? <span className="note"> ({s.tag})</span> : null}</th>
                  <td className="num tabular">{fmt(s.total)}</td>
                  <td className="num tabular">{fmt(s.thisWeek)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="empty">No verified contributors yet.</p>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="section-head">Decisions people say changed</h2>
        <p className="text-ink-2">
          From the &ldquo;Did anything here change what you plan to do?&rdquo; question on result pages. Anonymous: no names or accounts are stored with an answer.
        </p>
        <dl className="grid max-w-xl grid-cols-3 gap-4 border-t-2 border-ink pt-3">
          {(Object.keys(ANSWERS) as Answer[]).map((a) => (
            <div key={a}>
              <dt className="text-sm text-ink-2">{ANSWERS[a]}</dt>
              <dd className="figure tabular">{fmt(feedback[a])}</dd>
            </div>
          ))}
        </dl>
        {feedback.latest.some((f) => f.note) ? (
          <ul className="mt-4 max-w-3xl">
            {feedback.latest
              .filter((f) => f.note)
              .map((f) => (
                <li key={f.id} className="border-b border-rule py-3">
                  <p>{f.note}</p>
                  <p className="note mt-1">
                    {ANSWERS[f.answer as Answer] ?? f.answer} · {f.page} · {f.createdAt.toISOString().slice(0, 10)}
                  </p>
                </li>
              ))}
          </ul>
        ) : (
          <p className="empty">No written answers yet.</p>
        )}
      </section>

      {clubs.length ? (
        <section>
          <h2 className="section-head">Clubs with five or more members</h2>
          <ul className="mt-2">
            {clubs.map((c) => (
              <li key={c.name} className="flex justify-between border-b border-rule py-2">
                <span>{c.name}</span>
                <span className="tabular">{c.n}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
