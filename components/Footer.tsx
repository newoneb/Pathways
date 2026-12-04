import Link from "next/link";

// The one Evergreen band (D-071): the ivory wordmark, the brand's primary line, then the privacy promise,
// the data credits and the site links. Growth is used here only, for link underlines on Evergreen.
const LINKS = [["/careers", "Career paths"], ["/live", "Live recruiting"], ["/explore", "Explore"], ["/clubs/new", "Club pages"], ["/search", "Firms and schools"], ["/account", "Your account"], ["/privacy", "Privacy"]];

export function Footer() {
  return (
    <footer className="bg-ink text-paper">
      <div className="wrap py-10 sm:py-12">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5 border-b border-[#3f5d53] pb-8">
          <img src="/brand/aheadways-wordmark-ivory.svg" alt="Aheadways" width={183} height={32} className="h-8 w-auto" />
          <p className="font-display text-[clamp(1.5rem,3.2vw,2.25rem)] font-bold leading-tight tracking-[-0.022em]">There is more than one way forward.</p>
        </div>
        <div className="grid gap-6 pt-8 text-sm sm:grid-cols-[1fr_auto]">
          <div className="max-w-xl space-y-2">
            <p>
              Aheadways publishes aggregates of five or more verified people, as ranges. No individual path is ever shown.{" "}
              <Link href="/privacy" className="underline decoration-growth">How the numbers are protected</Link>
            </p>
            <p className="text-[0.8125rem] leading-normal text-on-ink-2">
              Figures marked as Census data come from the U.S. Census Bureau. School and company directories: Hipo&apos;s university list (MIT license), SEC
              EDGAR, FDIC, NCES IPEDS and CMS hospital data (public domain). Internship openings: employers&apos; public job boards and the Pitt CSC &amp;
              Simplify internship list, each linked to the employer&apos;s own page.
            </p>
            <p className="text-[0.8125rem] leading-normal text-on-ink-2">
              Job titles: this site includes information from the O*NET® 31.0 Database by the U.S. Department of Labor, Employment and Training
              Administration (USDOL/ETA), used under the{" "}
              <a href="https://creativecommons.org/licenses/by/4.0/" className="underline decoration-growth" rel="license noopener noreferrer" target="_blank">CC BY 4.0 license</a>. Aheadways has
              modified some of this information to match its own role names; USDOL/ETA has not approved, endorsed, or tested these modifications. O*NET® is a
              trademark of USDOL/ETA.
            </p>
          </div>
          <ul className="grid grid-cols-2 gap-x-6 gap-y-1 sm:text-right">
            {LINKS.map(([href, label]) => (
              <li key={href}>
                <Link href={href} className="inline-flex min-h-11 items-center underline decoration-growth">{label}</Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}
