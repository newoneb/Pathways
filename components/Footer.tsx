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
        <ul className="grid grid-cols-2 gap-x-6 gap-y-1 sm:text-right">
          {[["/satisfaction", "Satisfaction index"], ["/how-to-become", "How to become"], ["/wrapped", "Recruiting Wrapped"], ["/search", "Firms and schools"], ["/account", "Your account"], ["/privacy", "Privacy"]].map(([href, label]) => (
            <li key={href}>
              <Link href={href} className="underline">{label}</Link>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
}
