"use client";
import { useState } from "react";

export function LoginForm({ next }: { next?: string }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<{ done?: boolean; sent?: boolean; error?: string; devLink?: string }>({});
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const res = await fetch("/api/auth/start", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, next }) });
        const data = await res.json();
        setState(data.ok ? { done: true, sent: Boolean(data.sent), devLink: data.devLink } : { error: data.error });
      }}
    >
      <label className="block">
        <span className="label">Email</span>
        <input className="field" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@school.edu" />
      </label>
      <button className="btn">Email me a sign-in link</button>
      {state.done && state.sent ? <p className="lock" role="status">Sent. Check your inbox (and spam folder). The link works for 30 minutes.</p> : null}
      {state.done && !state.sent && !state.devLink ? (
        <p className="border border-alert bg-alert-tint p-3 text-alert" role="alert">
          We couldn&apos;t send the email just now. Please try again in a few minutes.
        </p>
      ) : null}
      {state.devLink ? (
        <p className="note">
          <a href={state.devLink} className="underline">Dev sign-in link</a>
        </p>
      ) : null}
      {state.error ? (
        <p className="border border-alert bg-alert-tint p-3 text-alert" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
