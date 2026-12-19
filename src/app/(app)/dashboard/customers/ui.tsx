"use client";
import { useState } from "react";

// A plain GET form that also submits as soon as a dropdown changes.
export function FilterForm({ children }: { children: React.ReactNode }) {
  return (
    <form method="get" action="/dashboard/customers" className="cfilters" onChange={(e) => { if (e.target instanceof HTMLSelectElement) e.currentTarget.requestSubmit(); }}>
      {children}
    </form>
  );
}

export function CopyNumber({ phone }: { phone: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" onClick={async () => { await navigator.clipboard.writeText(phone); setDone(true); setTimeout(() => setDone(false), 1500); }}>
      {done ? "Copied" : "Copy"}
    </button>
  );
}
