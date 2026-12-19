"use client";
import { useRef, useState } from "react";

// Pick one date and the Today page shows that day only. The key on this form keeps the box in step with the page.
// While it's empty it says "Pick a date"; the browser's own dd/mm/yyyy only shows once someone starts typing.
export function DayPick({ day }: { day?: string }) {
  const form = useRef<HTMLFormElement>(null);
  const [typing, setTyping] = useState(false);
  const empty = !day && !typing;
  return (
    <form method="get" action="/dashboard" ref={form} className={`day-pick${empty ? " empty-date" : ""}`}>
      <input
        className="input" type="date" name="d" defaultValue={day} required min="2020-01-01" max="2099-12-31" aria-label="Pick a date" title="Pick a date"
        onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* an older browser: its own icon still works */ } }}
        onKeyDown={(e) => { if (/^\d$/.test(e.key)) setTyping(true); }}
        onBlur={(e) => { if (!e.currentTarget.value && !e.currentTarget.validity.badInput) setTyping(false); }}
        onChange={(e) => {
          const box = e.currentTarget;
          if (box.value && box.validity.valid) form.current?.requestSubmit(); // a year typed halfway isn't valid yet
          else if (!box.value && !box.validity.badInput && day) window.location.assign("/dashboard?p=7"); // cleared: back to the last 7 days
        }}
      />
      {empty && <span aria-hidden>Pick a date</span>}
    </form>
  );
}
