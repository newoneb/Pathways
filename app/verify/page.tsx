import Link from "next/link";
import { PageHead } from "@/components/ExitsView";
import { VerifyButton } from "@/components/VerifyButton";

// The page a sign-in email opens (D-051). Opening it changes nothing; the button signs in.
// Email security scanners open links but don't press buttons, so they can't use the link up.
export const metadata = { title: "Sign in", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string; next?: string }> }) {
  const { token, next } = await searchParams;
  if (!token) {
    return (
      <div className="max-w-md">
        <PageHead title="Sign in" />
        <p className="mt-6">
          This link is missing its code. <Link href="/login" className="underline">Request a new sign-in link</Link>.
        </p>
      </div>
    );
  }
  return (
    <div className="max-w-md">
      <PageHead title="One more step">
        <p className="standfirst mt-3">Press the button to finish signing in.</p>
      </PageHead>
      <form method="post" action="/api/auth/verify" className="mt-8 space-y-4 border-t-2 border-ink pt-5">
        <input type="hidden" name="token" value={token} />
        {next ? <input type="hidden" name="next" value={next} /> : null}
        <VerifyButton />
        <p className="note">
          Email apps sometimes open links to check them for safety. This step makes sure only you can use yours. The link
          works once, for 30 minutes.
        </p>
      </form>
    </div>
  );
}
