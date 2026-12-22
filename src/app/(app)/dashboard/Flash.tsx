"use client";
// The message after doing something ("Day closed."), with a button to put it away. It also comes out of the web address,
// so refreshing doesn't bring it back. Give it a new `key` on each page load, so the same message can show twice in a row.
import { useEffect, useState } from "react";

export function Flash({ text, ok }: { text: string; ok: boolean }) {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const u = new URL(window.location.href);
    if (!u.searchParams.has("m")) return;
    u.searchParams.delete("m");
    window.history.replaceState(null, "", u);
  }, []);
  if (gone) return null;
  return (
    <div className={`${ok ? "ok-bar" : "alert-bar"} flash`} role={ok ? "status" : "alert"}>
      <span>{text}</span>
      <button type="button" className="flash-x" aria-label="Dismiss message" onClick={() => setGone(true)}>×</button>
    </div>
  );
}
