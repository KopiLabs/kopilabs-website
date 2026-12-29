"use client";
// Drag a lesson to another time in the By time week or Day view. Dropping it changes nothing yet: it opens the side panel, which asks first.
// Only times the lesson can really start at are offered (from the database), and it snaps to the nearest one.
// Mouse and pen only. On a phone the calendar is a list, and the side panel does the same for everyone.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { startsFor, type Start } from "../booking-actions";

type Spot = Start & { el: HTMLElement; col: HTMLElement; top: number };

export function DragLessons({ px, from, first, last }: { px: number; from: number; first: string; last: string }) {
  const router = useRouter();
  const [say, setSay] = useState("");
  const [opening, open] = useTransition();
  const clear = useRef(() => {});

  // the free spots stay on screen until the side panel is there
  useEffect(() => { if (!opening) clear.current(); }, [opening]);
  useEffect(() => { if (!say) return; const t = setTimeout(() => setSay(""), 8000); return () => clearTimeout(t); }, [say]);

  useEffect(() => {
    let el: HTMLElement | null = null, box: HTMLElement | null = null;
    let sx = 0, sy = 0, x = 0, y = 0, grab = 0, scrolled = 0, on = false, scroll = 0;
    let blocked: { col: HTMLElement; el: HTMLElement; why: string }[] = [];
    let spots: Spot[] | null = null, hit: Spot | undefined, wait: Promise<void> = Promise.resolve();

    const tidy = () => {
      spots?.forEach((s) => s.el.remove());
      blocked.forEach((s) => s.el.remove()); blocked = [];
      spots = null; hit = undefined; on = false;
      clearInterval(scroll);
      if (el) { el.classList.remove("drag"); el.style.transform = ""; }
      document.body.classList.remove("dragging-lesson");
      el = null;
    };
    clear.current = tidy;

    const place = () => {
      if (!el || !on) return;
      el.style.transform = `translate(${x - sx}px, ${y - sy + (box?.scrollTop ?? 0) - scrolled}px)`;
      const near = (spots ?? []).filter((s) => { const r = s.col.getBoundingClientRect(); return x >= r.left && x < r.right; })
        .map((s) => ({ s, far: Math.abs(y - grab - s.col.getBoundingClientRect().top - s.top) })).sort((a, b) => a.far - b.far)[0];
      const now = near && near.far <= 50 * px ? near.s : undefined;
      if (now !== hit) { hit?.el.classList.remove("on"); now?.el.classList.add("on"); hit = now; }
    };

    const begin = () => {
      const it = el!;
      on = true; setSay("");
      box = it.closest<HTMLElement>(".cal"); scrolled = box?.scrollTop ?? 0;
      it.classList.add("drag"); document.body.classList.add("dragging-lesson");
      scroll = window.setInterval(() => { // near the top or bottom edge the grid moves along
        const r = box?.getBoundingClientRect();
        if (!r || !box) return;
        const by = y < r.top + 70 ? -10 : y > r.bottom - 40 ? 10 : 0;
        if (by) { box.scrollTop += by; place(); }
      }, 30);
      wait = startsFor(it.dataset.id!, first, last).catch(() => null).then((got) => {
        if (el !== it || !on) return;
        if (!got) { tidy(); setSay("Free times didn't load. Try again."); return; }
        spots = got.list.flatMap((s) => {
          const col = document.querySelector<HTMLElement>(`.cal .day[data-day="${s.day}"]${it.dataset.p ? `:is([data-p="${it.dataset.p}"], :not([data-p]))` : ""}`);
          if (!col) return [];
          const top = (s.min - from) * px, mark = document.createElement("div");
          mark.className = "spot"; mark.textContent = s.label; mark.style.top = `${top + 1}px`; mark.style.height = `${it.offsetHeight}px`;
          col.append(mark);
          return [{ ...s, el: mark, col, top }];
        });
        // days they can't go to turn grey and say why, so a white gap that belongs to someone else isn't mistaken for a free time
        document.querySelectorAll<HTMLElement>(".cal .day[data-day]").forEach((col) => {
          if (col.classList.contains("shut") || spots!.some((s) => s.col === col)) return;
          const other = !!col.dataset.p && col.dataset.p !== it.dataset.p, off = got.off.includes(col.dataset.day!);
          const day = new Date(`${col.dataset.day}T00:00:00Z`).toLocaleDateString("en-SG", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
          const why = other ? `To give it to someone else, click the lesson and change the staff member.` : off ? `${got.who} isn't working on ${day}.` : `${got.who} has no free times on ${day}.`;
          const el = document.createElement("div"), text = document.createElement("span");
          el.className = "noway"; text.textContent = other ? `${got.who}'s only` : off ? `${got.who} isn't working` : "No free times"; el.append(text);
          col.append(el); blocked.push({ col, el, why });
        });
        place();
      });
    };

    const down = (e: PointerEvent) => {
      const t = (e.target as Element).closest?.<HTMLElement>(".ev[data-id]");
      if (!t || el || e.button !== 0 || e.pointerType === "touch" || e.ctrlKey || e.metaKey || e.shiftKey) return;
      el = t; on = false; sx = x = e.clientX; sy = y = e.clientY; grab = y - t.getBoundingClientRect().top;
    };
    const move = (e: PointerEvent) => {
      if (!el) return;
      x = e.clientX; y = e.clientY;
      if (!on) { if (Math.hypot(x - sx, y - sy) < 6) return; begin(); }
      e.preventDefault(); place();
    };
    const up = async () => {
      if (!el) return;
      if (!on) { el = null; return; } // a plain click opens the lesson as usual
      const it = el, stop = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
      window.addEventListener("click", stop, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", stop, true), 0);
      window.removeEventListener("pointermove", move); // it stays where it was dropped while the free times finish loading
      await wait;
      window.addEventListener("pointermove", move);
      if (el !== it || !on) return;
      place();
      if (!hit) {
        const under = blocked.find((s) => { const r = s.col.getBoundingClientRect(); return x >= r.left && x < r.right; });
        const text = under?.why ?? (spots?.length ? "It can't start there. Drop it on one of the dashed boxes." : "No free times on screen for this booking.");
        tidy(); setSay(text); return;
      }
      const to = `${it.dataset.go}&drop=${Date.now()}&to=${encodeURIComponent(hit.at)}`;
      clearInterval(scroll); on = false;
      open(() => router.push(to, { scroll: false }));
    };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && el && on) tidy(); };
    // the browser's own link dragging would cancel ours; it can also pick up the empty-time link underneath the lesson
    const native = (e: DragEvent) => { if (el || (e.target as Element).closest?.(".ev[data-id]")) e.preventDefault(); };

    window.addEventListener("pointerdown", down); window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", tidy); window.addEventListener("keydown", key); window.addEventListener("dragstart", native);
    return () => {
      tidy();
      window.removeEventListener("pointerdown", down); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", tidy); window.removeEventListener("keydown", key); window.removeEventListener("dragstart", native);
    };
  }, [px, from, first, last, router]);

  return <>{say && <p className="drag-say" role="status">{say}</p>}{opening && <i className="kopi page" />}</>;
}
