// A shared Recruiting Wrapped card. Shows only what its owner chose; gone once they revoke it.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { WrappedCard } from "@/components/WrappedCard";
import { getDb } from "@/lib/db";
import { countEvent } from "@/lib/events";
import { getCard } from "@/lib/wrapped";

type Props = { params: Promise<{ token: string }> };
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const card = await getCard(await getDb(), token);
  if (!card) return { title: "Not found", robots: { index: false } };
  const description = card.items.map((i) => `${i.label}: ${i.value}`).join(" · ");
  const image = `/api/wrapped/${token}?size=wide`;
  return { title: card.headline, description, robots: { index: false }, openGraph: { title: card.headline, description, images: [{ url: image, width: 1200, height: 630 }] }, twitter: { card: "summary_large_image", title: card.headline, description, images: [image] } };
}

export default async function SharedWrapped({ params }: Props) {
  const { token } = await params;
  const db = await getDb();
  const card = await getCard(db, token);
  if (!card) notFound();
  await countEvent(db, "wrapped_view");
  return (
    <div className="mx-auto grid max-w-4xl items-center gap-10 md:grid-cols-[minmax(0,1fr)_18rem]">
      <WrappedCard data={card} />
      <div className="space-y-4">
        <h1 className="font-display text-3xl font-semibold">Recruiting, wrapped.</h1>
        <p className="text-ink-2">Track your applications on Aheadways and get your own card at the end of the season. Then see where people like you actually ended up.</p>
        <Link href="/wrapped" className="btn">Make my Wrapped</Link>
        <p><Link href="/twins" className="text-accent-ink underline">Find my career twins</Link></p>
      </div>
    </div>
  );
}
