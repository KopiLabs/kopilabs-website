"use client";
// The customer's private link with a Copy button.
import { useState } from "react";

export function CopyLink({ url }: { url: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="linkrow">
      <input className="input" readOnly value={url} aria-label="Customer link" onFocus={(e) => e.currentTarget.select()} />
      <button type="button" className="btn" onClick={async () => { await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 2000); }}>{done ? "Copied" : "Copy link"}</button>
    </div>
  );
}
