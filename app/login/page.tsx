import { PageHead } from "@/components/ExitsView";
import { LoginForm } from "@/components/LoginForm";

export const metadata = { title: "Sign in", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string; why?: string }> }) {
  const { error, next, why } = await searchParams;
  return (
    <div className="max-w-md">
      <PageHead title="Sign in">
        <p className="standfirst mt-3">{why === "track" ? "Sign in to track firms and get an email when they open or are about to close." : why === "club" ? "Sign in to create your club's page." : "No passwords. Aheadways emails you a one-time link."}</p>
      </PageHead>
      {error === "expired" ? (
        <p className="mt-6 border border-alert bg-alert-tint p-3 text-alert" role="alert">
          That link expired or was already used. Request a new one.
        </p>
      ) : null}
      <div className="mt-8 border-t-2 border-ink pt-5">
        <LoginForm next={next} />
      </div>
    </div>
  );
}
