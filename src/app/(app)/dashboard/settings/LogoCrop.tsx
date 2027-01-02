"use client";
// Crop a picture to a square: drag to move it, zoom with the slider, the wheel or two fingers. With a keyboard, the arrow keys move it.
import { useEffect, useRef, useState } from "react";
import { Submit } from "../../Busy";

const SIDE = 512, MOST = 4; // the saved square, in pixels, and how far it zooms in
// zoom 1 fills the square. Less shows more of a long picture, with empty space beside it. x and y: how far it is moved, in squares.
type View = { zoom: number; x: number; y: number };

export function LogoCrop({ pic, busy, save, cancel }: { pic: ImageBitmap; busy: boolean; save: (square: Blob | null) => void; cancel: () => void }) {
  const box = useRef<HTMLDialogElement>(null), big = useRef<HTMLCanvasElement>(null), page = useRef<HTMLCanvasElement>(null), menu = useRef<HTMLCanvasElement>(null);
  const short = Math.min(pic.width, pic.height), least = short / Math.max(pic.width, pic.height);
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });

  // no empty space on a side that could be filled; a side that can't be filled stays in the middle
  const fit = (v: View): View => {
    const zoom = Math.min(MOST, Math.max(least, v.zoom));
    const room = (side: number) => Math.max(0, ((side / short) * zoom - 1) / 2), keep = (n: number, r: number) => Math.min(r, Math.max(-r, n));
    return { zoom, x: keep(v.x, room(pic.width)), y: keep(v.y, room(pic.height)) };
  };
  const move = (dx: number, dy: number) => setView((v) => fit({ ...v, x: v.x + dx, y: v.y + dy }));
  // what is in the middle stays in the middle
  const zoomBy = (k: number) => setView((v) => { const zoom = Math.min(MOST, Math.max(least, v.zoom * k)), by = zoom / v.zoom; return fit({ zoom, x: v.x * by, y: v.y * by }); });

  const draw = (c: HTMLCanvasElement | null, side: number) => {
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return null;
    c.width = c.height = side;
    ctx.imageSmoothingQuality = "high";
    const k = (side / short) * view.zoom, w = pic.width * k, h = pic.height * k;
    ctx.drawImage(pic, (side - w) / 2 + view.x * side, (side - h) / 2 + view.y * side, w, h);
    return c;
  };
  useEffect(() => { draw(big.current, SIDE); draw(page.current, 176); draw(menu.current, 72); });

  useEffect(() => { box.current?.showModal(); }, []);
  // React's own wheel listener can't stop the page from scrolling
  useEffect(() => {
    const c = big.current;
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoomBy(Math.exp(-e.deltaY * 0.0015)); };
    c?.addEventListener("wheel", wheel, { passive: false });
    return () => c?.removeEventListener("wheel", wheel);
  });

  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const drag = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const all = fingers.current, was = all.get(e.pointerId);
    if (!was || busy) return;
    const gap = () => { const [a, b] = [...all.values()]; return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
    const side = e.currentTarget.clientWidth, before = gap();
    all.set(e.pointerId, { x: e.clientX, y: e.clientY });
    move((e.clientX - was.x) / side / all.size, (e.clientY - was.y) / side / all.size);
    if (before > 0) zoomBy(gap() / before);
  };
  const lift = (e: React.PointerEvent) => { fingers.current.delete(e.pointerId); };
  const KEYS: Record<string, [number, number]> = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] };
  const slide = Math.log(view.zoom / least) / Math.log(MOST / least); // even steps feel even

  return (
    <dialog ref={box} className="ask crop" aria-labelledby="crop-h" onCancel={(e) => { e.preventDefault(); if (!busy) cancel(); }}>
      <div className="crop-in">
        <h3 id="crop-h">Crop your logo</h3>
        <p className="note">Drag the picture to move it. Use the slider to zoom.</p>
        <canvas ref={big} className="crop-big" width={SIDE} height={SIDE} tabIndex={0} role="img" aria-label="Your picture. Use the arrow keys to move it."
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); }}
          onPointerMove={drag} onPointerUp={lift} onPointerCancel={lift}
          onKeyDown={(e) => { const k = KEYS[e.key]; if (k && !busy) { e.preventDefault(); move(...k); } }} />
        <label className="crop-zoom">Zoom
          <input type="range" min={0} max={100} step={1} value={Math.round(slide * 100)} disabled={busy} aria-valuetext={`${Math.round(view.zoom * 100)}%`}
            onChange={(e) => zoomBy((least * (MOST / least) ** (Number(e.target.value) / 100)) / view.zoom)} />
        </label>
        {least < 0.99 && (
          <div className="crop-fit">
            <button type="button" className="btn sm" disabled={busy} onClick={() => setView({ zoom: 1, x: 0, y: 0 })}>Fill the square</button>
            <button type="button" className="btn sm" disabled={busy} onClick={() => setView({ zoom: least, x: 0, y: 0 })}>Show the whole picture</button>
          </div>
        )}
        <div className="crop-see" aria-hidden>
          <span><canvas ref={page} className="crop-page" />Booking page</span>
          <span><canvas ref={menu} className="crop-menu" />Menu</span>
        </div>
        <div className="crop-acts">
          <button type="button" className="btn" disabled={busy} onClick={cancel}>Cancel</button>
          <Submit type="button" className="btn primary" busy={busy} onClick={() => {
            const c = draw(document.createElement("canvas"), SIDE);
            if (c) c.toBlob(save, "image/webp", 0.92); else save(null); // a browser that can't write WebP gives a PNG, which is fine too
          }}>Save logo</Submit>
        </div>
      </div>
    </dialog>
  );
}
