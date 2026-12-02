import Link from "next/link";
import { SearchBox } from "@/components/SearchBox";

export default function NotFound() {
  return (
    <div className="max-w-3xl py-6">
      <h1 className="headline">There&apos;s no page here</h1>
      <p className="standfirst mt-4">The link may be old, or the firm or school may not be in the directory yet. Search for it instead.</p>
      <div className="mt-8">
        <SearchBox />
      </div>
      <p className="mt-6">
        <Link href="/" className="font-semibold text-accent-ink underline">
          Back to the front page
        </Link>
      </p>
    </div>
  );
}
