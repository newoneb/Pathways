import Link from "next/link";

export function Footer() {
  return (
    <footer className="border-t border-rule">
      <div className="mx-auto flex max-w-3xl flex-wrap gap-x-5 gap-y-2 px-4 py-6 text-xs text-muted sm:px-6">
        <span>Exits shows only aggregates of 5+ verified people. No individual path is ever shown.</span>
        <Link href="/privacy" className="underline">How we protect you</Link>
        <Link href="/account" className="underline">Your account</Link>
        <span>Some figures come from U.S. Census Bureau data and are labeled where they appear.</span>
      </div>
    </footer>
  );
}
