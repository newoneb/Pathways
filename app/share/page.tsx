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
    <div className="mx-auto max-w-2xl">
      <section className="border-y-2 border-ink py-8">
        <h1 className="headline">People with my profile end up in:</h1>
        {items ? (
          <ol className="mt-6">
            {items.map((i, n) => (
              <li key={n} className="flex items-baseline justify-between gap-4 border-b border-rule py-3">
                <span className="font-display text-2xl font-semibold">{i.label}</span>
                <span className="tabular font-display text-3xl font-semibold text-accent">{i.pct}%</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="empty mt-6">This share link is invalid or has expired.</p>
        )}
        <p className="note mt-4">From Aheadways: aggregates of verified career paths, five people or more per figure.</p>
      </section>
      <Link href="/match" className="btn mt-8">
        See where people like you end up
      </Link>
    </div>
  );
}
