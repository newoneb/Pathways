"use client";
import { useState } from "react";

export function CopyLink({ url, label = "Copy invite link" }: { url: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <input readOnly value={url} className="w-full rounded-md border border-rule bg-card px-3 py-2 text-sm" onFocus={(e) => e.target.select()} aria-label="Invite link" />
      <button
        type="button"
        className="shrink-0 rounded-md bg-ink px-3 py-2 text-sm font-medium text-white"
        onClick={async () => {
          await navigator.clipboard.writeText(url);
          setCopied(true);
        }}
      >
        {copied ? "Copied" : label}
      </button>
    </div>
  );
}
