import Link from "next/link";
import { currentUserId } from "@/lib/session";

// Four places (D-060): what's happening now, everything to explore, your own applications, and your path.
const SECTIONS = [
  { href: "/careers", label: "Careers" },
  { href: "/live", label: "Live recruiting" },
  { href: "/explore", label: "Explore" },
  { href: "/tracker", label: "My applications" },
];

export async function Header() {
  const signedIn = Boolean(await currentUserId().catch(() => null));
  return (
    <header className="border-b border-ink bg-paper">
      <nav className="wrap flex flex-wrap items-center gap-x-6 gap-y-1 py-3 sm:py-4" aria-label="Main">
        <Link href="/" className="mr-auto font-serif text-[1.75rem] font-semibold leading-none tracking-[-0.02em] text-ink no-underline">
          Exits
        </Link>
        <Link href={signedIn ? "/account" : "/login"} className="text-[0.9375rem] text-ink-2 no-underline hover:text-ink lg:order-last">
          {signedIn ? "Account" : "Sign in"}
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
        </ul>
      </nav>
    </header>
  );
}
