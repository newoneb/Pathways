"use client";
// "Did this change your plans?" (D-064). One tap, optional note, no account and nothing about the person stored.
import { useState } from "react";

const CHOICES: [string, string][] = [
  ["changed", "Yes, it changed my plans"],
  ["confirmed", "It confirmed my plans"],
  ["no", "Not really"],
];

export function DecisionPrompt({ page }: { page: string }) {
  const [answer, setAnswer] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const send = async (a: string, n: string) => {
    setState("sending");
    try {
      const res = await fetch("/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ page, answer: a, note: n }) });
      setState(res.ok ? "done" : "error");
    } catch {
      setState("error");
    }
  };
  if (state === "done") {
    return (
      <section className="mt-14 border-t border-rule pt-5" aria-live="polite">
        <p className="font-semibold">Thank you. That helps us show what actually helps people decide.</p>
      </section>
    );
  }
  return (
    <section className="mt-14 border-t border-rule pt-5" aria-labelledby={`decide-${page}`}>
      <h2 id={`decide-${page}`} className="font-sans text-base font-semibold">Did anything here change what you plan to do?</h2>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Your answer">
        {CHOICES.map(([v, label]) => (
          <button key={v} type="button" aria-pressed={answer === v} className="seg min-h-11 !px-4 !text-base" onClick={() => setAnswer(v)}>
            {label}
          </button>
        ))}
      </div>
      {answer ? (
        <form
          className="mt-4 max-w-xl space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void send(answer, note);
          }}
        >
          {answer !== "no" ? (
            <label className="block">
              <span className="label">{answer === "changed" ? "What will you do differently? (optional)" : "What did it confirm? (optional)"}</span>
              <textarea className="field" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="No names, please. Only the Aheadways team reads this." />
            </label>
          ) : null}
          <button className="btn" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Send"}</button>
          {state === "error" ? <p role="alert" className="text-sm text-alert">That didn&apos;t send. Try again in a minute.</p> : null}
        </form>
      ) : null}
    </section>
  );
}
