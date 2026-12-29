"use client";
// The side panel of the calendar. Opening it moves the keyboard (and a screen reader) to its title, Escape or Close puts it away,
// and closing goes back to whatever opened it. The calendar behind stays usable, so this is not a modal.
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { BusyLink } from "../../Busy";

// What opened it carries data-opens with the same name. The grid and the phone list are both on the page, so take the one that shows.
const opener = (name: string) => [...document.querySelectorAll<HTMLElement>(`[data-opens="${CSS.escape(name)}"]`)].find((x) => x.offsetParent !== null);

export function Drawer({ opens, close, title, head, children }: { opens: string; close: string; title: ReactNode; head?: ReactNode; children: ReactNode }) {
  const router = useRouter();
  const top = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    top.current?.focus({ preventScroll: true });
    return () => { if (!document.activeElement || document.activeElement === document.body) opener(opens)?.focus({ preventScroll: true }); };
  }, [opens]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog[open], .ev.drag")) return;
      // the first Escape only leaves the box being typed in, so a half-filled form isn't lost by accident
      if ((e.target as Element).matches?.("input, select, textarea")) { top.current?.focus({ preventScroll: true }); return; }
      router.push(close, { scroll: false });
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [close, router]);

  return (
    <div className="drawer" role="dialog" aria-labelledby="drawer-h">
      <div className="dh">
        <div><h2 id="drawer-h" ref={top} tabIndex={-1}>{title}</h2>{head}</div>
        <BusyLink className="btn sm ghost" href={close} scroll={false} prefetch={false}>Close</BusyLink>
      </div>
      {children}
    </div>
  );
}
