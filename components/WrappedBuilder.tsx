"use client";
// Choose what your card shows (nothing is public until you create a link), preview it live, then share.
import { useMemo, useState, useTransition } from "react";
import { createCardAction, revokeCardAction } from "@/app/wrapped/actions";
import { buildCard, FIELDS, type WrappedStats } from "@/lib/wrapped-card";
import { CopyLink } from "./CopyLink";
import { WrappedCard } from "./WrappedCard";
import { withVia } from "@/lib/via";

export function WrappedBuilder({ stats, site, cards }: { stats: WrappedStats; site: string; cards: { token: string; headline: string; createdAt: string }[] }) {
  const [fields, setFields] = useState<string[]>(FIELDS.filter(([, , on]) => on).map(([k]) => k));
  const [theme, setTheme] = useState("ink");
  const [headline, setHeadline] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const data = useMemo(() => buildCard(stats, fields, theme, headline), [stats, fields, theme, headline]);
  const url = token ? withVia(`${site}/w/${token}`, "wrapped") : null;
  const toggle = (k: string) => {
    setToken(null);
    setFields(fields.includes(k) ? fields.filter((x) => x !== k) : [...fields, k]);
  };
  return (
    <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
      <div className="space-y-6">
        <fieldset className="mx-0 border-0 border-t-2 border-solid border-ink p-0 pt-4">
          <legend className="sr-only">What your card shows</legend>
          <p aria-hidden className="font-semibold">What your card shows</p>
          <p className="mt-1 text-sm text-ink-2">Nothing is shared until you create a link. Firm names stay off unless you tick them.</p>
          <ul className="mt-3 space-y-2">
            {FIELDS.map(([k, label]) => {
              const v = stats[k as keyof WrappedStats];
              const empty = v === null || (Array.isArray(v) && !v.length);
              return (
                <li key={k}>
                  <label className={`flex items-center gap-3 ${empty ? "text-ink-2" : ""}`}>
                    <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={fields.includes(k)} disabled={empty} onChange={() => toggle(k)} />
                    <span>{label}</span>
                    <span className="tabular ml-auto text-sm text-ink-2">{empty ? "none" : Array.isArray(v) ? v.slice(0, 2).join(", ") : String(v)}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
        <label className="block">
          <span className="label">Headline (optional)</span>
          <input className="field" maxLength={60} value={headline} placeholder={`My ${stats.cycle} recruiting, wrapped`} onChange={(e) => { setHeadline(e.target.value); setToken(null); }} />
        </label>
        <div>
          <span className="label">Colours</span>
          <div className="flex gap-2">
            {[["ink", "Evergreen"], ["green", "Growth"], ["paper", "Ivory"]].map(([k, l]) => (
              <button key={k} type="button" className="seg" aria-pressed={theme === k} onClick={() => { setTheme(k); setToken(null); }}>{l}</button>
            ))}
          </div>
        </div>
        {!token ? (
          <button type="button" className="btn" disabled={pending || data.items.length === 0} onClick={() => start(async () => setToken(await createCardAction({ cycle: stats.cycle, fields, theme, headline })))}>
            {pending ? "Creating…" : "Create my share link"}
          </button>
        ) : null}
        {url && token ? (
          <div className="space-y-4 border-t border-rule pt-4">
            <p className="font-semibold">Your card is live.</p>
            <CopyLink url={url} label="Copy link" />
            <div className="flex flex-wrap gap-2">
              <a className="seg no-underline" href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`} target="_blank" rel="noreferrer">Share on LinkedIn</a>
              <a className="seg no-underline" href={`/api/wrapped/${token}?size=story&download=1`}>Download for Instagram stories</a>
              <a className="seg no-underline" href={`/api/wrapped/${token}?size=square&download=1`}>Download square image</a>
              <a className="seg no-underline" href={`sms:?&body=${encodeURIComponent(`My recruiting, wrapped: ${url}`)}`}>Text it</a>
            </div>
          </div>
        ) : null}
        {cards.length ? (
          <div className="space-y-2 border-t border-rule pt-4">
            <p className="font-semibold">Your live cards</p>
            <ul>
              {cards.map((c) => (
                <li key={c.token} className="flex items-baseline justify-between gap-4 border-b border-rule py-2 text-sm">
                  <a className="underline" href={`/w/${c.token}`}>{c.headline}</a>
                  <span className="text-ink-2">{c.createdAt}</span>
                  <button type="button" className="text-alert underline" onClick={() => start(async () => revokeCardAction(c.token))}>Take down</button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      <div className="lg:sticky lg:top-6 lg:self-start">
        <WrappedCard data={data} />
      </div>
    </div>
  );
}
