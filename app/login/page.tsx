import { LoginForm } from "@/components/LoginForm";

export const metadata = { title: "Sign in", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <div className="max-w-md">
      <h1 className="text-3xl font-semibold">Sign in</h1>
      <p className="mt-2 text-sm text-muted">No passwords. We email you a one-time link.</p>
      {error === "expired" ? <p className="mt-3 rounded-md bg-warm-soft p-3 text-sm text-warm">That link expired or was already used. Request a new one.</p> : null}
      <div className="mt-5">
        <LoginForm />
      </div>
    </div>
  );
}
