import Link from "next/link";

export function Header() {
  return (
    <header className="border-b border-rule bg-paper/95">
      <nav className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 text-sm sm:px-6" aria-label="Main">
        <Link href="/" className="mr-auto font-serif text-xl font-semibold tracking-tight text-ink no-underline">
          Exits
        </Link>
        <Link href="/submit" className="rounded-full bg-accent px-3 py-1.5 font-medium text-white hover:opacity-90 sm:order-last">Add your path</Link>
        <div className="flex w-full gap-5 sm:w-auto">
          <Link href="/plan-b" className="text-muted hover:text-ink">Plan B</Link>
          <Link href="/how-to-become" className="text-muted hover:text-ink">How to become</Link>
          <Link href="/match" className="text-muted hover:text-ink">People like you</Link>
        </div>
      </nav>
    </header>
  );
}
