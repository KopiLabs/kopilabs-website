"use client";
// Close a whole day, or only some hours of it (an early closing, a morning off). The database checks everything again.
import { useState } from "react";
import { clock } from "@/lib/clock";
import { closeDay } from "../calendar-actions";
import { Submit } from "../../Busy";

const TIMES = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`);

export function CloseForm({ view, who, min, day }: { view: string; who: string; min: string; day: string }) {
  const [part, setPart] = useState(false);
  const [from, setFrom] = useState("13:00");
  const [to, setTo] = useState("18:00");
  const ends = TIMES.filter((t) => t > from); // the end is always after the start
  const moveStart = (t: string) => { setFrom(t); if (to <= t) setTo(TIMES[Math.min(TIMES.indexOf(t) + 4, TIMES.length - 1)]); };
  return (
    <form action={closeDay} className="closed-add dc">
      <input type="hidden" name="v" value={view} /><input type="hidden" name="p" value={who} />
      <label className="note">Date<input className="input" type="date" name="day" min={min} required defaultValue={day} /></label>
      <div className="pills" role="group" aria-label="How long are you closed?">
        <button type="button" aria-pressed={!part} onClick={() => setPart(false)}>All day</button>
        <button type="button" aria-pressed={part} onClick={() => setPart(true)}>Part of the day</button>
      </div>
      {part && (
        <div className="closed-hours">
          <label className="note">Closed from<select className="input" name="from" value={from} onChange={(e) => moveStart(e.target.value)}>{TIMES.slice(0, -1).map((t) => <option key={t} value={t}>{clock(t)}</option>)}</select></label>
          <label className="note">Until<select className="input" name="to" value={to} onChange={(e) => setTo(e.target.value)}>{ends.map((t) => <option key={t} value={t}>{clock(t)}</option>)}</select></label>
        </div>
      )}
      <label className="note">Why (optional)<input className="input" name="reason" maxLength={80} placeholder={part ? "e.g. Staff training" : "e.g. Chinese New Year"} /></label>
      <Submit className="btn primary">{part ? "Close these hours" : "Close this day"}</Submit>
    </form>
  );
}
