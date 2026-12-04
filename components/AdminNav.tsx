import Link from "next/link";

const LINKS: [string, string][] = [["/admin", "Overview"], ["/admin/records", "Records"], ["/admin/entry", "New entry"], ["/admin/import", "CSV import"], ["/admin/enrichment", "Enrichment import"], ["/admin/postings", "Board postings"], ["/admin/sources", "Job boards"], ["/admin/milestones", "Milestones"]];

export function AdminNav({ current }: { current: string }) {
  return (
    <nav aria-label="Admin" className="flex flex-wrap gap-2 border-b border-rule pb-4">
      {LINKS.map(([href, label]) => (
        <Link key={href} href={href} aria-current={current === href ? "page" : undefined} className="seg no-underline aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-paper">
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function AdminOnly() {
  return (
    <div>
      <h1 className="headline">Admin</h1>
      <p className="mt-2 text-sm">
        Admins only.{" "}
        <Link href="/login" className="text-accent underline">
          Sign in
        </Link>{" "}
        with an admin account.
      </p>
    </div>
  );
}
