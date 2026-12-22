"use client";
// Keeps an open calendar up to date, so a booking made by the bot appears without refreshing the page: once a minute while the
// page is being looked at, and when someone comes back to it. It waits while a form is in use, so nothing moves under the hand.
import { useRouter } from "next/navigation";
import { useEffect } from "react";

const EVERY = 60_000;

export function LiveRefresh() {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    const check = () => {
      if (document.visibilityState !== "visible" || !navigator.onLine || Date.now() - last < EVERY - 1000) return;
      if (document.querySelector(".nb, dialog[open], .dragging-lesson, .ev.drag") || document.activeElement?.matches("input, select, textarea")) return;
      last = Date.now();
      router.refresh();
    };
    const timer = setInterval(check, 5000);
    document.addEventListener("visibilitychange", check);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", check); };
  }, [router]);
  return null;
}
