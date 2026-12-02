import Link from "next/link";

const SECTIONS = [
  { href: "/plan-b", label: "Plan B" },
  { href: "/how-to-become", label: "How to become" },
  { href: "/match", label: "People like you" },
];

export function Header() {
  return (
    <header className="border-b border-ink bg-paper">
      <nav className="wrap flex flex-wrap items-center gap-x-6 gap-y-1 py-3 sm:py-4" aria-label="Main">
        <Link href="/" className="mr-auto font-serif text-[1.75rem] font-semibold leading-none tracking-[-0.02em] text-ink no-underline">
          Exits
        </Link>
        <Link href="/submit" className="btn sm:order-last">
          Add your path
        </Link>
        <ul className="-mx-2 flex w-full gap-1 overflow-x-auto text-[0.9375rem] sm:mx-0 sm:w-auto sm:gap-5">
          {SECTIONS.map((s) => (
            <li key={s.href}>
              <Link href={s.href} className="flex min-h-11 items-center whitespace-nowrap px-2 text-ink-2 no-underline hover:text-ink sm:px-0">
                {s.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
