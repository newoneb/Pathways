// F6 share landing: the card plus Open Graph tags, so the link previews as an image.
import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { countEvent } from "@/lib/events";
import { decodeShare } from "@/lib/share";

type Props = { searchParams: Promise<{ d?: string }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const d = (await searchParams).d;
  const items = decodeShare(d);
  const description = items ? `People with my profile end up in: ${items.map((i) => `${i.label} (${i.pct}%)`).join(", ")}.` : "Where people like you actually end up.";
  const image = `/api/og${items && d ? `?d=${encodeURIComponent(d)}` : ""}`;
  return {
    title: "People with my profile end up in…",
    description,
    openGraph: { title: "People with my profile end up in…", description, images: [{ url: image, width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", title: "People with my profile end up in…", description, images: [image] },
    robots: { index: false },
  };
}

export default async function SharePage({ searchParams }: Props) {
  const items = decodeShare((await searchParams).d);
  await countEvent(await getDb(), "share_view");
  return (
    <div className="mx-auto max-w-xl">
      <div className="rounded-2xl border border-rule bg-card p-6 shadow-sm">
        <p className="text-sm uppercase tracking-wide text-muted">Exits</p>
        <h1 className="mt-2 text-3xl font-semibold">People with my profile end up in:</h1>
        {items ? (
          <ol className="mt-5 space-y-3">
            {items.map((i, n) => (
              <li key={n} className="flex items-baseline justify-between gap-4 border-b border-rule/70 pb-2">
                <span className="font-serif text-xl">{i.label}</span>
                <span className="font-serif text-2xl text-accent">{i.pct}%</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-4 text-muted">This share link is invalid or has expired.</p>
        )}
      </div>
      <Link href="/match" className="mt-6 inline-block rounded-md bg-accent px-4 py-2 text-sm font-medium text-white no-underline">
        See where people like you end up
      </Link>
    </div>
  );
}
