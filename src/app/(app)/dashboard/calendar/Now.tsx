"use client";
// Says which days are on screen when they change, for a screen reader, and keeps the keyboard on the page when what was pressed is gone
// (a day in the month view, for example).
import { useEffect, useRef } from "react";

export function Now({ text }: { text: string }) {
  const last = useRef(text);
  useEffect(() => {
    if (last.current === text) return;
    last.current = text;
    if (!document.activeElement || document.activeElement === document.body) document.querySelector<HTMLElement>(".cal-title h2")?.focus();
  }, [text]);
  return <p className="vh" role="status">{text}</p>;
}
