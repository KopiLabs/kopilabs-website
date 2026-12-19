"use client";
import { useRef } from "react";

// Pick one date and the Today page shows that day only. The key on this form keeps the box in step with the page.
export function DayPick({ day }: { day?: string }) {
  const form = useRef<HTMLFormElement>(null);
  return (
    <form method="get" action="/dashboard" ref={form} className="day-pick">
      <input
        className="input" type="date" name="d" defaultValue={day} required min="2020-01-01" max="2099-12-31" aria-label="Show one date" title="Show one date"
        onChange={(e) => { if (e.currentTarget.value && e.currentTarget.validity.valid) form.current?.requestSubmit(); }} // a year typed halfway isn't valid yet
      />
    </form>
  );
}
