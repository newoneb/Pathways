import Link from "next/link";

export function Footer() {
  return (
    <footer className="border-t border-ink">
      <div className="wrap grid gap-6 py-8 text-sm text-ink-2 sm:grid-cols-[1fr_auto]">
        <div className="max-w-xl space-y-2">
          <p>
            Exits publishes aggregates of five or more verified people, as ranges. No individual path is ever shown.{" "}
            <Link href="/privacy" className="underline">How the numbers are protected</Link>
          </p>
          <p className="note">
            Figures marked as Census data come from the U.S. Census Bureau. School and company directories: Hipo&apos;s university list (MIT license), SEC
            EDGAR, FDIC and NCES IPEDS (public domain).
          </p>
        </div>
        <ul className="flex gap-5 sm:flex-col sm:gap-1 sm:text-right">
          <li>
            <Link href="/account" className="underline">Your account</Link>
          </li>
          <li>
            <Link href="/privacy" className="underline">Privacy</Link>
          </li>
        </ul>
      </div>
    </footer>
  );
}
