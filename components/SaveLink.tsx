"use client";
// Saves a report or comparison link to the signed-in person's dashboard.
import { useState } from "react";

export function SaveLink({ kind, title, path }: { kind: string; title: string; path: string }) {
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  return (
    <button
      type="button"
      className="btn-quiet text-accent-ink"
      disabled={state === "saving" || state === "saved"}
      onClick={async () => {
        setState("saving");
        const res = await fetch("/api/saved", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, title, path }) });
        setState(res.ok ? "saved" : "error");
      }}
    >
      {state === "saved" ? "Saved to your dashboard" : state === "error" ? "Couldn't save. Try again" : "Save to my dashboard"}
    </button>
  );
}
