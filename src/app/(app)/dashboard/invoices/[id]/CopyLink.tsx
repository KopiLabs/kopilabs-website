"use client";
// The customer's private link with a Copy button.
import { useState } from "react";

export function CopyLink({ url, label = "Customer link" }: { url: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="linkrow">
      <input className="input" readOnly value={url} aria-label={label} onFocus={(e) => e.currentTarget.select()} />
      <button type="button" className="btn" onClick={async () => { await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 2000); }}>{done ? "Copied" : "Copy link"}</button>
    </div>
  );
}

// A small Copy link for a row in a list.
export function CopyButton({ url }: { url: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" className="btn sm ghost" onClick={async () => { await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 2000); }}>{done ? "Copied" : "Copy link"}</button>;
}
