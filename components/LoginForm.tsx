"use client";
import { useState } from "react";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<{ sent?: boolean; error?: string; devLink?: string }>({});
  return (
    <form
      className="space-y-3 rounded-lg border border-rule bg-card p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const res = await fetch("/api/auth/start", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) });
        const data = await res.json();
        setState(data.ok ? { sent: true, devLink: data.devLink } : { error: data.error });
      }}
    >
      <label className="block text-sm">
        <span className="font-medium">Email</span>
        <input className="mt-1 w-full rounded-md border border-rule bg-card px-3 py-2" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
      </label>
      <button className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white">Email me a sign-in link</button>
      {state.sent ? <p className="text-sm">Check your inbox. The link works for 30 minutes.</p> : null}
      {state.devLink ? <p className="text-xs"><a href={state.devLink} className="underline">Dev sign-in link</a></p> : null}
      {state.error ? <p className="text-sm text-warm" role="alert">{state.error}</p> : null}
    </form>
  );
}
