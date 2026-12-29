"use client";
// Weekly hours, set by group: tap the days, pick a start and an end, add a break if there is one. Days with other hours go in
// another group. Saved as plain time blocks per day (10am to 7pm with a 1pm to 3pm break = two blocks). The server checks again.
import { useState, type FormEvent } from "react";
import { clock } from "@/lib/clock";
import { saveHours } from "../settings-actions";
import { Submit } from "../../Busy";

type Pair = [string, string];
type Day = { d: number; label: string; blocks: Pair[] };
type Group = { days: number[]; from: string; to: string; breaks: Pair[] };

const TIMES = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`);

// Days with the same blocks become one group; the gaps between blocks are the breaks.
function toGroups(week: Day[]): Group[] {
  const found = new Map<string, Group>();
  for (const { d, blocks } of week) {
    if (!blocks.length) continue;
    const key = blocks.flat().join(), same = found.get(key);
    if (same) { same.days.push(d); continue; }
    const breaks = blocks.slice(1).map((b, i): Pair => [blocks[i][1], b[0]]).filter(([a, b]) => a < b);
    found.set(key, { days: [d], from: blocks[0][0], to: blocks[blocks.length - 1][1], breaks });
  }
  return found.size ? [...found.values()] : [{ days: [1, 2, 3, 4, 5], from: "09:00", to: "18:00", breaks: [] }];
}
const sorted = (g: Group) => [...g.breaks].sort((x, y) => x[0].localeCompare(y[0]));
function problem(g: Group): string | null {
  if (!g.days.length) return null; // a group with no days isn't saved
  if (g.to <= g.from) return "The end must be after the start.";
  const b = sorted(g);
  if (b.some(([x, y]) => y <= x)) return "A break must end after it starts.";
  if (b.some(([x, y]) => x <= g.from || y >= g.to)) return "A break must be inside the working hours.";
  if (b.some(([x], i) => i > 0 && x <= b[i - 1][1])) return "Two breaks overlap or touch. Make them one break.";
  return null;
}
function toBlocks(g: Group): Pair[] {
  const edges = [g.from, ...sorted(g).flat(), g.to];
  return Array.from({ length: edges.length / 2 }, (_, i): Pair => [edges[i * 2], edges[i * 2 + 1]]);
}

function Time({ value, label, onChange }: { value: string; label: string; onChange: (v: string) => void }) {
  const all = TIMES.includes(value) ? TIMES : [...TIMES, value].sort(); // keep an odd saved time like 10:05
  return <select className="input" value={value} aria-label={label} onChange={(e) => onChange(e.target.value)}>{all.map((t) => <option key={t} value={t}>{clock(t)}</option>)}</select>;
}

export function HoursForm({ provider, week, back }: { provider: string; week: Day[]; back: string }) {
  const [groups, setGroups] = useState(() => toGroups(week));
  const [tried, setTried] = useState(false);
  const change = (i: number, part: Partial<Group>) => setGroups(groups.map((g, n) => (n === i ? { ...g, ...part } : g)));
  // a day has one set of hours, so choosing it here takes it out of the other groups
  const toggle = (i: number, d: number) => {
    const add = !groups[i].days.includes(d);
    setGroups(groups.map((g, n) => ({ ...g, days: [...g.days.filter((x) => x !== d), ...(n === i && add ? [d] : [])] })));
  };
  const addBreak = (i: number) => {
    const g = groups[i], last = sorted(g).at(-1), start = last ? last[1] : g.from;
    const free = TIMES.filter((t) => t > start && t < g.to);
    const at = !last && free.includes("13:00") && free.includes("14:00") ? free.indexOf("13:00") : Math.floor(free.length / 3);
    if (free.length > 1) change(i, { breaks: [...g.breaks, [free[at], free[Math.min(at + 4, free.length - 1)]]] });
  };
  const off = week.filter(({ d }) => !groups.some((g) => g.days.includes(d))).map((x) => x.label);

  function check(e: FormEvent) {
    if (groups.some(problem)) { e.preventDefault(); setTried(true); }
  }
  return (
    <form action={saveHours} onSubmit={check}>
      <input type="hidden" name="provider" value={provider} />
      {groups.flatMap((g) => g.days.flatMap((d) => toBlocks(g).map(([a, b], n) => (
        <span key={`${d}-${n}`} hidden><input type="hidden" name={`start_${d}`} value={a} /><input type="hidden" name={`end_${d}`} value={b} /></span>
      ))))}
      {groups.map((g, i) => {
        const wrong = problem(g);
        return (
          <fieldset className="hgroup" key={i} aria-label={i ? `Other hours ${i}` : "Working hours"}>
            <div className="hline">
              <span>Days</span>
              <div className="days">
                {week.map(({ d, label }) => <button key={d} type="button" className="dpick" aria-pressed={g.days.includes(d)} aria-label={label} onClick={() => toggle(i, d)}>{label.slice(0, 3)}</button>)}
              </div>
            </div>
            <div className="hline">
              <span>Works</span>
              <div className="hrow"><Time value={g.from} label="Start" onChange={(from) => change(i, { from })} /> to <Time value={g.to} label="End" onChange={(to) => change(i, { to })} /></div>
            </div>
            {g.breaks.map(([a, b], n) => (
              <div className="hline" key={n}>
                <span>Break</span>
                <div className="hrow">
                  <Time value={a} label="Break start" onChange={(v) => change(i, { breaks: g.breaks.map((x, k): Pair => (k === n ? [v, x[1]] : x)) })} /> to <Time value={b} label="Break end" onChange={(v) => change(i, { breaks: g.breaks.map((x, k): Pair => (k === n ? [x[0], v] : x)) })} />
                  <button type="button" className="lnk" onClick={() => change(i, { breaks: g.breaks.filter((_, k) => k !== n) })}>Remove</button>
                </div>
              </div>
            ))}
            <div className="hline">
              <span />
              <div className="acts">
                <button type="button" className="lnk" onClick={() => addBreak(i)}>+ Add a break</button>
                {groups.length > 1 && <button type="button" className="lnk" onClick={() => setGroups(groups.filter((_, k) => k !== i))}>Remove these hours</button>}
              </div>
            </div>
            {!g.days.length && groups.length > 1 && <p className="hmsg">Tap the days that have these hours.</p>}
            {wrong && <p className="hmsg bad" role={tried ? "alert" : "status"}>{wrong}</p>}
          </fieldset>
        );
      })}
      <button type="button" className="btn" onClick={() => setGroups([...groups, { days: [], from: "09:00", to: "13:00", breaks: [] }])}>+ Different hours on some days</button>
      <p className="hoff">{off.length === 7 ? "No working days, so can't be booked." : off.length ? `Days off: ${off.join(", ")}` : "No days off."}</p>
      <div className="acts"><Submit className="btn primary">Save hours</Submit><a className="btn" href={back}>Cancel</a></div>
    </form>
  );
}
