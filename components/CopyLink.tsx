"use client";
import { useState } from "react";

export function CopyLink({ url, label = "Copy invite link" }: { url: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <input readOnly value={url} className="field text-sm" onFocus={(e) => e.target.select()} aria-label="Invite link" />
      <button
        type="button"
        className="btn shrink-0"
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
