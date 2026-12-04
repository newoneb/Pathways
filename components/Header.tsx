import Link from "next/link";
import { currentUserId } from "@/lib/session";

// Four places (D-060): what's happening now, everything to explore, your own applications, and your path.
const SECTIONS = [
  { href: "/careers", label: "Careers" },
  { href: "/live", label: "Live recruiting" },
  { href: "/explore", label: "Explore" },
  { href: "/tracker", label: "My applications" },
];

// The compact lockup (D-071): 160 px wide on phones, the brand's minimum for the wordmark. On phones the
// sign-in link moves into the menu row so the wordmark and the main button share the first row.
export async function Header() {
  const signedIn = Boolean(await currentUserId().catch(() => null));
  const account = { href: signedIn ? "/account" : "/login", label: signedIn ? "Account" : "Sign in" };
  return (
    <header className="border-b border-ink bg-paper">
      <nav className="wrap flex flex-wrap items-center gap-x-4 gap-y-1 py-3 sm:gap-x-6 sm:py-4" aria-label="Main">
        <Link href="/" className="mr-auto flex min-h-11 items-center no-underline">
          <img src="/brand/aheadways-wordmark.svg" alt="Aheadways" width={160} height={28} className="h-7 w-auto sm:h-[1.875rem]" />
        </Link>
        <Link href={account.href} className="hidden text-[0.9375rem] text-ink-2 no-underline hover:text-ink sm:inline lg:order-last">
          {account.label}
        </Link>
        <Link href="/submit" className="btn lg:order-last">
          Add your path
        </Link>
        <ul className="-mx-2 flex w-full flex-wrap gap-x-1 text-[0.9375rem] lg:mx-0 lg:w-auto lg:flex-nowrap lg:gap-5">
          {SECTIONS.map((s) => (
            <li key={s.href}>
              <Link href={s.href} className="flex min-h-11 items-center whitespace-nowrap px-2 text-ink-2 no-underline hover:text-ink lg:px-0">
                {s.label}
              </Link>
            </li>
          ))}
          <li className="sm:hidden">
            <Link href={account.href} className="flex min-h-11 items-center whitespace-nowrap px-2 text-ink-2 no-underline hover:text-ink">
              {account.label}
            </Link>
          </li>
        </ul>
      </nav>
    </header>
  );
}
