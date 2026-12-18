"use client";
// The weekly hours form. It checks the times before sending, so a mistake never wipes what was typed. The server checks again.
import { useRef, type FormEvent } from "react";
import { saveHours } from "../settings-actions";

type Day = { d: number; label: string; blocks: [string, string][] };

export function HoursForm({ provider, week, back }: { provider: string; week: Day[]; back: string }) {
  const form = useRef<HTMLFormElement>(null);
  const boxes = (d: number, edge: "start" | "end") => Array.from(form.current!.querySelectorAll<HTMLInputElement>(`[name=${edge}_${d}]`));
  const clear = () => form.current!.querySelectorAll("input").forEach((i) => i.setCustomValidity(""));

  function check(e: FormEvent) {
    clear();
    const stop = (box: HTMLInputElement, why: string) => { e.preventDefault(); box.setCustomValidity(why); box.reportValidity(); };
    for (const { d } of week) {
      const ends = boxes(d, "end");
      const used = boxes(d, "start").map((a, i) => ({ a, b: ends[i] })).filter(({ a, b }) => a.value || b.value);
      for (const { a, b } of used) {
        if (!a.value) return stop(a, "Add a start time, or clear the end time.");
        if (!b.value) return stop(b, "Add an end time, or clear the start time.");
        if (b.value <= a.value) return stop(b, "The end must be after the start.");
      }
      used.sort((x, y) => x.a.value.localeCompare(y.a.value));
      const clash = used.find((x, i) => i > 0 && x.a.value < used[i - 1].b.value);
      if (clash) return stop(clash.a, "This overlaps the other block on the same day.");
    }
  }
  function copyMonday() {
    clear();
    for (const edge of ["start", "end"] as const) {
      const from = boxes(1, edge).map((i) => i.value);
      for (const d of [2, 3, 4, 5]) boxes(d, edge).forEach((i, n) => { i.value = from[n] ?? ""; });
    }
  }

  const most = Math.max(2, ...week.map((x) => x.blocks.length)); // the same number of blocks every day, so copying never drops one
  return (
    <form action={saveHours} ref={form} onSubmit={check} onInput={clear}>
      <input type="hidden" name="provider" value={provider} />
      <div className="hours">
        {week.map(({ d, label, blocks }) => (
          <div className="hday" key={d}>
            <span>{label}</span>
            <div className="hblocks">
              {Array.from({ length: most }, (_, i) => (
                <div className="hrow" key={i}>
                  <input className="input" type="time" name={`start_${d}`} defaultValue={blocks[i]?.[0] ?? ""} aria-label={`${label} start${i ? `, block ${i + 1}` : ""}`} />
                  <span className="note">to</span>
                  <input className="input" type="time" name={`end_${d}`} defaultValue={blocks[i]?.[1] ?? ""} aria-label={`${label} end${i ? `, block ${i + 1}` : ""}`} />
                </div>
              ))}
              {d === 1 && <button className="btn" type="button" onClick={copyMonday}>Copy Monday to Tue–Fri</button>}
            </div>
          </div>
        ))}
      </div>
      <div className="acts"><button className="btn primary" type="submit">Save hours</button><a className="btn" href={back}>Cancel</a></div>
    </form>
  );
}
