"use client";
// Type the 6-digit code from the sign-in email to sign in on this browser (D-073).
import { useState } from "react";

export function CodeEntry({ email, next, devCode }: { email: string; next?: string; devCode?: string }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const res = await fetch("/api/auth/code", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, code, next }) });
        const data = (await res.json().catch(() => null)) as { ok: boolean; to?: string; error?: string } | null;
        if (data?.ok && data.to) {
          window.location.assign(data.to);
          return;
        }
        setBusy(false);
        setError(data?.error ?? "Something went wrong. Try again.");
      }}
    >
      <label className="block">
        <span className="label">Or type the 6-digit code from the email</span>
        <input
          className="field tabular max-w-[11rem] text-lg tracking-[0.25em]"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 \-]{6,8}"
          maxLength={8}
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
          aria-describedby="code-help"
          data-testid="code-input"
        />
      </label>
      <p id="code-help" className="note">
        Use the code if the link opens in your mail app or on another device. The code signs in this browser.
      </p>
      <button className="btn" disabled={busy}>
        {busy ? "Signing in…" : "Sign in here"}
      </button>
      {error ? (
        <p className="border border-alert bg-alert-tint p-3 text-alert" role="alert">
          {error}
        </p>
      ) : null}
      {devCode ? (
        <p className="note">
          Dev mode code: <span data-testid="dev-code">{devCode}</span>
        </p>
      ) : null}
    </form>
  );
}
