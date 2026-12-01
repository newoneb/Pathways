import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-10">
      <h1 className="text-3xl font-semibold">Not found</h1>
      <p className="mt-2 text-muted">We don&apos;t have a page for that yet.</p>
      <Link href="/" className="mt-4 inline-block text-accent underline">
        Search firms, schools and goals
      </Link>
    </div>
  );
}
