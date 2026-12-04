"use client";
import { useState } from "react";

/** Submit button for the sign-in form; turns off after the first press so a double click sends one request. */
export function VerifyButton() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="btn"
      disabled={busy}
      onClick={(e) => {
        if (busy) return;
        const form = e.currentTarget.form;
        if (!form) return;
        e.preventDefault();
        setBusy(true);
        form.requestSubmit();
      }}
    >
      {busy ? "Signing in…" : "Sign in to Aheadways"}
    </button>
  );
}
