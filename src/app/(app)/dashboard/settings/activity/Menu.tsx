"use client";
// One filter button and the list that drops down from it. Every choice inside is a link, so picking one applies it straight away.
import { useEffect, useRef, type ReactNode } from "react";

export function Menu({ label, value, on, children }: { label: string; value: string; on: boolean; children: ReactNode }) {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = () => { if (box.current) box.current.open = false; };
    const press = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && box.current?.open) { close(); box.current.querySelector("summary")?.focus(); } };
    document.addEventListener("pointerdown", press);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", press); document.removeEventListener("keydown", key); };
  }, []);
  return (
    <details className={`fmenu${on ? " on" : ""}`} name="log-filter" ref={box}>
      <summary aria-label={`${label}: ${value}`}>{on ? <b>{value}</b> : label}
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
      </summary>
      <div className="fpop">{children}</div>
    </details>
  );
}
