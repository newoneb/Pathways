import Link from "next/link";
import { getDb } from "@/lib/db";
import { demoInNumbers } from "@/lib/settings";

// The band on every page while made-up people are in the numbers (D-074). It follows what the last
// recompute used, so it never disappears while demo data is still in the tables.
export async function DemoStrip() {
  const on = await demoInNumbers(await getDb()).catch(() => false);
  if (!on) return null;
  return (
    <div className="border-b border-accent-line bg-accent-tint" role="note" data-testid="demo-strip">
      <p className="wrap py-2 text-sm text-ink">
        <strong>Demo data.</strong> The numbers on this site include made-up students so every feature can be tried. They aren&apos;t real people.{" "}
        <Link href="/privacy#labels" className="underline">What this means</Link>
      </p>
    </div>
  );
}
