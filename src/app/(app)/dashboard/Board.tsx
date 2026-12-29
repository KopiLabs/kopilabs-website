"use client";
// The part of Today that each person arranges: favourites on top, then widgets. The widgets themselves are drawn on the server and handed in;
// this only decides which ones show, in what order and how wide. Changes stay in `draft` until Done.
import { startTransition, useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { MAX_FAVS, packToday, type Cell, type TodayLayout } from "@/lib/today";
import { saveToday } from "./today-actions";

export type Shortcut = { id: string; label: string; about: string; href: string; icon: string; badge?: number };
export type Widget = { id: string; title: string; about: string; half: boolean };
type Kind = "fav" | "cell";

const Draw = ({ d, size = 20 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);
const CROSS = "M6 6l12 12M18 6 6 18", PLUS = "M12 5v14M5 12h14", UP = "M6 15l6-6 6 6", DOWN = "M6 9l6 6 6-6";
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// The button in the page's top bar. The board lives further down, so it is told with an event.
export const Customise = () => (
  <button type="button" className="btn customise" onClick={() => dispatchEvent(new Event("today:edit"))}><Draw d="M4 7h9M19 7h1M4 17h1M11 17h9M16 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8 20a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" size={16} />Customise</button>
);

// Two halves sit side by side; a half with no neighbour takes the whole width.
function rowsOf(cells: Cell[]) {
  const rows: Cell[][] = [];
  let open = false;
  for (const c of cells) {
    if (c.half && open) rows.at(-1)!.push(c); else rows.push([c]);
    open = c.half;
  }
  return rows;
}
const swap = <T,>(list: T[], from: number, to: number) => { const next = [...list]; next.splice(to, 0, ...next.splice(from, 1)); return next; };

export function Board({ saved, standard, shortcuts, widgets, nodes, link }: {
  saved: TodayLayout; standard: TodayLayout; shortcuts: Shortcut[]; widgets: Widget[]; nodes: Record<string, ReactNode>; link: string | null;
}) {
  const [draft, setDraft] = useState<TodayLayout | null>(null);
  const [saving, setSaving] = useState(false), [failed, setFailed] = useState(false);
  const [said, setSaid] = useState(""), [toast, setToast] = useState("");
  const [held, setHeld] = useState<string | null>(null), [dragged, setDragged] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null), gallery = useRef<HTMLDialogElement>(null);
  const layout = draft ?? saved, editing = !!draft;
  const fav = (id: string) => shortcuts.find((s) => s.id === id), widget = (id: string) => widgets.find((x) => x.id === id);

  useEffect(() => { const start = () => setDraft((d) => d ?? saved); addEventListener("today:edit", start); return () => removeEventListener("today:edit", start); }, [saved]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 2600); return () => clearTimeout(t); }, [toast]);

  // Widgets below the first screen rise into place the first time they are reached, once per visit.
  useEffect(() => {
    if (calm() || sessionStorage.getItem("today:seen")) return;
    sessionStorage.setItem("today:seen", "1");
    const below = [...root.current!.querySelectorAll(".wb-cell")].filter((x) => x.getBoundingClientRect().top > innerHeight);
    const io = new IntersectionObserver((list) => list.forEach((x) => { if (x.isIntersecting) { x.target.classList.replace("wb-wait", "wb-rise"); io.unobserve(x.target); } }), { rootMargin: "0px 0px -40px" });
    below.forEach((x) => { x.classList.add("wb-wait"); io.observe(x); });
    return () => { io.disconnect(); below.forEach((x) => x.classList.remove("wb-wait")); };
  }, []);

  // Make a change, and let everything glide from where it was to where it is now.
  const glide = useCallback((change: () => void) => {
    const all = () => [...root.current!.querySelectorAll<HTMLElement>("[data-k]")];
    const was = new Map(all().map((el) => [el.dataset.k, el.getBoundingClientRect()]));
    flushSync(change);
    if (calm()) return;
    for (const el of all()) {
      el.getAnimations().forEach((a) => a.cancel());
      const a = was.get(el.dataset.k), b = el.getBoundingClientRect();
      if (!a) el.animate([{ opacity: 0, transform: "scale(.96)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.7,.2,1)" });
      else if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 1) el.animate([{ transform: `translate(${a.x - b.x}px, ${a.y - b.y}px)` }, { transform: "none" }], { duration: 280, easing: "cubic-bezier(.2,.7,.2,1)" });
    }
  }, []);

  const edit = (f: (l: TodayLayout) => TodayLayout) => glide(() => setDraft((d) => d && f(d)));
  const place = useCallback((kind: Kind, id: string, to: (from: number, length: number) => number) => {
    glide(() => setDraft((d) => {
      if (!d) return d;
      if (kind === "fav") { const from = d.favs.indexOf(id), t = to(from, d.favs.length); return from < 0 || t < 0 || t >= d.favs.length ? d : { ...d, favs: swap(d.favs, from, t) }; }
      const from = d.cells.findIndex((c) => c.id === id), t = to(from, d.cells.length);
      return from < 0 || t < 0 || t >= d.cells.length ? d : { ...d, cells: swap(d.cells, from, t) };
    }));
  }, [glide]);
  const step = (kind: Kind, id: string, by: 1 | -1) => {
    const list = kind === "fav" ? layout.favs : layout.cells.map((c) => c.id), at = list.indexOf(id) + by;
    if (at < 0 || at >= list.length) return;
    const focused = document.activeElement as HTMLElement | null;
    place(kind, id, (from) => from + by);
    focused?.focus({ preventScroll: true });
    root.current!.querySelector(`[data-k="${kind}-${id}"]`)?.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
    setSaid(`${kind === "fav" ? fav(id)?.label : widget(id)?.title}: place ${at + 1} of ${list.length}`);
  };
  const arrows = (kind: Kind, id: string) => (e: React.KeyboardEvent) => {
    const by = ["ArrowUp", "ArrowLeft"].includes(e.key) ? -1 : ["ArrowDown", "ArrowRight"].includes(e.key) ? 1 : 0;
    if (by) { e.preventDefault(); step(kind, id, by); }
  };

  // Dragging: a copy follows the finger while the real one keeps its place in the page and the others make room.
  const lift = (kind: Kind, id: string) => (down: React.PointerEvent) => {
    if (down.button) return;
    const el = root.current!.querySelector<HTMLElement>(`[data-k="${kind}-${id}"]`)!;
    let copy: HTMLElement | null = null, x = down.clientX, y = down.clientY, rested = 0, raf = 0;
    const box = el.getBoundingClientRect(), dx = x - box.x, dy = y - box.y;
    const follow = () => { copy!.style.transform = `translate(${x - dx}px, ${y - dy}px) scale(1.02)`; };
    const tick = () => { // near the top or bottom edge the page scrolls by itself
      const near = y < 90 ? y - 90 : y > innerHeight - 110 ? y - innerHeight + 110 : 0;
      if (near) { scrollBy(0, near / 6); look(); }
      raf = requestAnimationFrame(tick);
    };
    const look = () => {
      if (performance.now() < rested) return;
      const over = document.elementsFromPoint(x, y).map((n) => n.closest<HTMLElement>(`[data-k^="${kind}-"]`)).find((n) => n && n !== el && n !== copy && root.current!.contains(n));
      const other = over?.dataset.k!.slice(kind.length + 1);
      if (!other) return;
      rested = performance.now() + 300; // let the others finish making room before asking again
      place(kind, id, () => [...root.current!.querySelectorAll<HTMLElement>(`[data-k^="${kind}-"]`)].filter((n) => n !== copy).findIndex((n) => n.dataset.k === `${kind}-${other}`));
    };
    const move = (e: PointerEvent) => {
      x = e.clientX; y = e.clientY;
      if (!copy) {
        if (Math.hypot(x - down.clientX, y - down.clientY) < 6) return;
        copy = el.cloneNode(true) as HTMLElement;
        copy.removeAttribute("data-k"); copy.inert = true; copy.classList.add("wb-lifted");
        Object.assign(copy.style, { width: `${box.width}px`, height: `${box.height}px` });
        root.current!.append(copy);
        setHeld(null); setDragged(`${kind}-${id}`);
        raf = requestAnimationFrame(tick);
      }
      follow(); look();
    };
    const end = () => {
      removeEventListener("pointermove", move); removeEventListener("pointerup", end); removeEventListener("pointercancel", end);
      cancelAnimationFrame(raf);
      if (!copy) return;
      addEventListener("click", (e) => { e.stopPropagation(); e.preventDefault(); }, { capture: true, once: true, signal: AbortSignal.timeout(50) }); // letting go is not a press
      const home = el.getBoundingClientRect(), done = () => { copy!.remove(); setDragged(null); };
      if (calm()) return done();
      copy.animate([{ transform: copy.style.transform }, { transform: `translate(${home.x}px, ${home.y}px)` }], { duration: 200, easing: "cubic-bezier(.2,.7,.2,1)" }).finished.then(done, done);
    };
    addEventListener("pointermove", move); addEventListener("pointerup", end); addEventListener("pointercancel", end);
  };

  const finish = () => {
    setSaving(true); setFailed(false);
    startTransition(async () => {
      const plain = JSON.stringify(packToday(layout)) === JSON.stringify(packToday(standard));
      const { ok } = await saveToday(plain ? null : packToday(layout)).catch(() => ({ ok: false }));
      startTransition(() => { setSaving(false); if (ok) { setDraft(null); setHeld(null); setToast("Saved. Only you see this layout."); scrollTo({ top: 0, behavior: calm() ? "auto" : "smooth" }); } else setFailed(true); });
    });
  };
  const share = async () => {
    try {
      if (matchMedia("(pointer: coarse)").matches && navigator.share) await navigator.share({ url: link! });
      else { await navigator.clipboard.writeText(link!); setToast("Booking link copied."); }
    } catch (e) { if ((e as Error).name !== "AbortError") setToast("Couldn't copy the link. It is in Settings > Business."); }
  };

  const face = (s: Shortcut) => <><span className="fav-ic"><Draw d={s.icon} /></span><span className="fav-nm">{s.label}</span>{!!s.badge && !editing && <span className="fav-n">{s.badge > 99 ? "99+" : s.badge}<span className="vh"> waiting</span></span>}</>;
  const favs = layout.favs.map(fav).filter((s): s is Shortcut => !!s);
  const known = layout.cells.filter((c) => widget(c.id));
  const rows = rowsOf(editing ? known : known.filter((c) => nodes[c.id]));
  const spare = widgets.filter((x) => !layout.cells.some((c) => c.id === x.id));
  const order = new Map(known.map((c, i) => [c.id, i]));

  return (
    <div className={`wb${editing ? " wb-on" : ""}`} ref={root}>
      <p className="vh" role="status">{said}</p>
      {(favs.length > 0 || editing) && (
        <nav className="favs" aria-label="Your favourites" style={{ "--cols": Math.max(6, Math.min(MAX_FAVS, favs.length + (editing ? 1 : 0))) } as CSSProperties}>
          {favs.map((s) => editing ? (
            <div className={`fav-edit${dragged === `fav-${s.id}` ? " wb-gap" : ""}`} data-k={`fav-${s.id}`} key={s.id}>
              <button type="button" className="fav" aria-pressed={held === s.id} aria-label={held && held !== s.id ? `Put ${fav(held)?.label} here` : `Move ${s.label}. Use the arrow keys, or press it and then press where it should go`}
                onPointerDown={lift("fav", s.id)} onKeyDown={arrows("fav", s.id)}
                onClick={() => { if (held && held !== s.id) { const to = layout.favs.indexOf(s.id); place("fav", held, () => to); setHeld(null); } else setHeld(held ? null : s.id); }}>{face(s)}</button>
              <button type="button" className="fav-x" aria-label={`Remove ${s.label}`} onClick={() => edit((l) => ({ ...l, favs: l.favs.filter((x) => x !== s.id) }))}><Draw d={CROSS} size={12} /></button>
            </div>
          ) : s.id === "share" ? <button type="button" className="fav" key={s.id} onClick={share}>{face(s)}</button>
            : <a className="fav" key={s.id} href={s.href}>{face(s)}</a>)}
          {editing && favs.length < MAX_FAVS && <button type="button" className="fav fav-add" onClick={() => gallery.current?.showModal()}><span className="fav-ic"><Draw d={PLUS} /></span><span className="fav-nm">Add</span></button>}
        </nav>
      )}

      {editing ? (
        <div className="wb-grid">
          {rows.flatMap((row) => row.map((c) => {
            const x = widget(c.id)!, at = order.get(c.id)!;
            return (
              <section className={`wb-card${row.length === 1 ? " wide" : ""}${dragged === `cell-${c.id}` ? " wb-gap" : ""}`} data-k={`cell-${c.id}`} key={c.id} aria-label={x.title}>
                <div className="wb-bar">
                  <button type="button" className="wb-grip" aria-label={`Move ${x.title}. Drag it, or use the arrow keys`} onPointerDown={lift("cell", c.id)} onKeyDown={arrows("cell", c.id)}>
                    <svg width="14" height="18" viewBox="0 0 14 18" fill="currentColor" aria-hidden>{[3, 9, 15].flatMap((cy) => [4, 10].map((cx) => <circle key={`${cx}${cy}`} cx={cx} cy={cy} r="1.5" />))}</svg><b>{x.title}</b>
                  </button>
                  <button type="button" disabled={at === 0} aria-label={`Move ${x.title} up`} onClick={() => step("cell", c.id, -1)}><Draw d={UP} size={16} /></button>
                  <button type="button" disabled={at === known.length - 1} aria-label={`Move ${x.title} down`} onClick={() => step("cell", c.id, 1)}><Draw d={DOWN} size={16} /></button>
                  <button type="button" className="wb-size" aria-label={`Make ${x.title} ${c.half ? "full" : "half"} width`} title={c.half ? "Full width" : "Half width"} onClick={() => edit((l) => ({ ...l, cells: l.cells.map((y) => (y.id === c.id ? { ...y, half: !y.half } : y)) }))}><Draw d={c.half ? "M3 6h18v12H3z" : "M3 6h18v12H3zM12 6v12"} size={16} /></button>
                  <button type="button" className="wb-x" aria-label={`Remove ${x.title}`} onClick={() => edit((l) => ({ ...l, cells: l.cells.filter((y) => y.id !== c.id) }))}><Draw d={CROSS} size={16} /></button>
                </div>
                <div className="wb-peek" inert>{nodes[c.id] ?? <p className="wb-none">Nothing to show today. It comes back when there is.</p>}</div>
              </section>
            );
          }))}
          {known.length === 0 && <p className="wb-none wide">No widgets on your page. Press Add to choose some.</p>}
        </div>
      ) : rows.map((row) => row.length === 1 ? <div className="wb-cell" key={row[0].id}>{nodes[row[0].id]}</div> : (
        <div className="wb-pair" key={row[0].id}>
          {[0, 1].map((side) => <div className="wb-col" key={side}>{row.filter((_, i) => i % 2 === side).map((c) => <div className="wb-cell" key={c.id} style={{ order: order.get(c.id) }}>{nodes[c.id]}</div>)}</div>)}
        </div>
      ))}

      {editing && (
        <div className="wb-dock" role="toolbar" aria-label="Customise Today">
          {failed && <p role="alert">That didn&apos;t save. Check your connection and try again.</p>}
          <button type="button" className="btn" onClick={() => gallery.current?.showModal()}><Draw d={PLUS} size={16} />Add</button>
          <button type="button" className="btn ghost" onClick={() => edit(() => standard)}>Reset</button>
          <span />
          <button type="button" className="btn ghost" disabled={saving} onClick={() => { setDraft(null); setHeld(null); setFailed(false); }}>Cancel</button>
          <button type="button" className="btn primary" aria-disabled={saving} data-busy={saving || undefined} onClick={() => { if (!saving) finish(); }}>Done</button>
        </div>
      )}
      {toast && <div className="wb-toast" role="status">{toast}</div>}

      {/* what can be added. Each widget is shown as it will really look, small */}
      <dialog className="gal" ref={gallery} aria-label="Add to Today" onClick={(e) => { if (e.target === gallery.current) gallery.current.close(); }}>
        {editing && <div className="gal-in">
          <header><h2>Add to Today</h2><button type="button" className="gal-x" aria-label="Close" onClick={() => gallery.current?.close()}><Draw d={CROSS} /></button></header>
          <h3>Favourites <span>{favs.length} of {MAX_FAVS}</span></h3>
          <div className="gal-favs">
            {shortcuts.map((s) => {
              const on = layout.favs.includes(s.id), full = !on && favs.length >= MAX_FAVS;
              return <button type="button" key={s.id} aria-pressed={on} disabled={full} onClick={() => edit((l) => ({ ...l, favs: on ? l.favs.filter((x) => x !== s.id) : [...l.favs, s.id] }))}>
                <span className="fav-ic"><Draw d={s.icon} size={18} /></span><span><b>{s.label}</b><small>{s.about}</small></span><i aria-hidden>{on && <Draw d="M5 12.5l4.5 4.5L19 7.5" size={14} />}</i></button>;
            })}
          </div>
          <h3>Widgets</h3>
          {spare.length === 0 ? <p className="note">Every widget is on your page.</p> : <div className="gal-wid">{spare.map((x) => (
            <article key={x.id}>
              <div className="gal-mini" inert aria-hidden><div>{nodes[x.id] ?? <p className="wb-none">Nothing to show today</p>}</div></div>
              <div><span><b>{x.title}</b><small>{x.about}</small></span><button type="button" className="btn sm" aria-label={`Add ${x.title}`} onClick={() => { edit((l) => ({ ...l, cells: [{ id: x.id, half: x.half }, ...l.cells] })); setSaid(`${x.title} added at the top`); }}>Add</button></div>
            </article>
          ))}</div>}
        </div>}
      </dialog>
    </div>
  );
}
