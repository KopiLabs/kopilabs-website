"use client";
// A number that rolls from what it was to what it is now, when the period changes or a lesson is marked. It never rolls just because
// the page opened. The movement is in app.css (.rolling); screen readers get the plain value.
import { useState, type CSSProperties } from "react";

const DIGITS = "0123456789".split("");

export function Rolling({ value }: { value: string }) {
  const [now, setNow] = useState(value), [was, setWas] = useState<string | null>(null);
  if (value !== now) { setWas(now); setNow(value); }
  const old = was?.replace(/\D/g, "") ?? "", count = value.replace(/\D/g, "").length;
  let seen = 0;
  return (
    <span className={`roll${was === null ? "" : " rolling"}`} role="img" aria-label={value} key={value}>
      {Array.from(value).map((ch, i) => {
        if (!/\d/.test(ch)) return <span aria-hidden key={i}>{ch}</span>;
        const place = count - ++seen; // 0 = ones, 1 = tens: each digit starts from the one in the same place
        return <span aria-hidden key={i} className="digit" style={{ "--n": Number(ch), "--from": Number(old[old.length - 1 - place] ?? 0), "--i": place } as CSSProperties}><span>{DIGITS.map((n) => <span key={n}>{n}</span>)}</span></span>;
      })}
    </span>
  );
}
