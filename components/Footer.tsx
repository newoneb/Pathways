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
            EDGAR, FDIC, NCES IPEDS and CMS hospital data (public domain). Internship openings: employers&apos; public job boards and the Pitt CSC &amp;
            Simplify internship list, each linked to the employer&apos;s own page.
          </p>
          <p className="note">
            Job titles: this site includes information from the O*NET® 31.0 Database by the U.S. Department of Labor, Employment and Training
            Administration (USDOL/ETA), used under the{" "}
            <a href="https://creativecommons.org/licenses/by/4.0/" className="underline" rel="license noopener noreferrer" target="_blank">CC BY 4.0 license</a>. Exits has
            modified some of this information to match its own role names; USDOL/ETA has not approved, endorsed, or tested these modifications. O*NET® is a
            trademark of USDOL/ETA.
          </p>
        </div>
        <ul className="grid grid-cols-2 gap-x-6 gap-y-1 sm:text-right">
          {[["/careers", "Career paths"], ["/live", "Live recruiting"], ["/explore", "Explore"], ["/clubs/new", "Club pages"], ["/search", "Firms and schools"], ["/account", "Your account"], ["/privacy", "Privacy"]].map(([href, label]) => (
            <li key={href}>
              <Link href={href} className="underline">{label}</Link>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
}
