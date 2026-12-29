"use client";
// Small interactive pieces of the customer page: the file picker, the follow-up form with quick dates, and the timeline filter.
import { useState, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import { Submit } from "../../../Busy";

export function FilePick({ action, id }: { action: (f: FormData) => void | Promise<void>; id: string }) {
  const [name, setName] = useState("");
  return (
    <form action={action} className="filepick">
      <input type="hidden" name="id" value={id} />
      <label className={`drop${name ? " has" : ""}`}>
        <input type="file" name="file" accept="application/pdf,image/png,image/jpeg" onChange={(e) => setName(e.target.files?.[0]?.name ?? "")} />
        <span className="drop-ico"><Icon name="upload" /></span>
        <span className="drop-text">
          <b>{name || "Choose a file"}</b>
          <small>{name ? "Ready to upload" : "PDF, PNG or JPG, up to 10 MB"}</small>
        </span>
      </label>
      <Submit className="btn primary" disabled={!name}>Upload</Submit>
    </form>
  );
}

export function FollowUpForm({ action, id, quick, team }: {
  action: (f: FormData) => void | Promise<void>; id: string; quick: { label: string; ymd: string }[]; team?: { id: string; label: string }[];
}) {
  const [due, setDue] = useState("");
  return (
    <form action={action} className="fu-form">
      <input type="hidden" name="id" value={id} />
      <label>What needs doing?
        <input className="input" name="title" maxLength={200} placeholder="e.g. Call back about pricing" required />
      </label>
      <div className="fu-when">
        <span className="lbl">When?</span>
        <div className="chips">
          {quick.map((q) => (
            <button type="button" key={q.ymd} className={`chip${due === q.ymd ? " on" : ""}`} onClick={() => setDue(q.ymd)}>{q.label}</button>
          ))}
          <input className="input date" name="due" type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date" required />
        </div>
      </div>
      {team && (
        <label>Who should do it? <span className="opt">optional</span>
          <select className="input" name="assigned_to" defaultValue="">
            <option value="">Anyone on the team</option>
            {team.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>
      )}
      <div><Submit className="btn primary">Save follow-up</Submit></div>
    </form>
  );
}

export type TimelineItem = {
  key: string; group: string; icon: IconName; tone: "teal" | "red" | "amber" | "muted" | "plain";
  type: "booking" | "note" | "message" | "other"; title: string; detail?: string; when: string; tag?: [string, string]; quote?: boolean;
};
const FILTERS: { id: "all" | TimelineItem["type"]; label: string }[] = [
  { id: "all", label: "All" }, { id: "booking", label: "Bookings" }, { id: "note", label: "Notes" }, { id: "message", label: "Messages" },
];

const FIRST = 5;

export function Timeline({ items, children }: { items: TimelineItem[]; children?: ReactNode }) {
  const [f, setF] = useState<"all" | TimelineItem["type"]>("all");
  const [limit, setLimit] = useState(FIRST);
  const matching = items.filter((i) => f === "all" || i.type === f), shown = matching.slice(0, limit);
  const count = (id: string) => (id === "all" ? items.length : items.filter((i) => i.type === id).length);
  return (
    <>
      {children}
      <div className="tl-filters" role="tablist" aria-label="Filter the timeline">
        {FILTERS.filter((x) => x.id === "all" || count(x.id) > 0).map((x) => (
          <button type="button" role="tab" aria-selected={f === x.id} key={x.id} className={`chip${f === x.id ? " on" : ""}`} onClick={() => { setF(x.id); setLimit(FIRST); }}>
            {x.label} <span className="n">{count(x.id)}</span>
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="note tl-empty">Nothing here yet.</p>}
      <ol className="tl">
        {shown.map((e, i) => (
          <li key={e.key} className={`tone-${e.tone}`}>
            {(i === 0 || shown[i - 1].group !== e.group) && <div className="tl-group">{e.group}</div>}
            <div className="tl-row">
              <span className="tl-dot"><Icon name={e.icon} /></span>
              <div className="tl-body">
                <div className="tl-head"><b>{e.title}</b>{e.tag && <span className={`tag ${e.tag[1]}`}>{e.tag[0]}</span>}</div>
                {e.quote && <blockquote>{e.detail}</blockquote>}
                <p className="note">{e.quote ? "" : e.detail ? `${e.detail} · ` : ""}{e.when}</p>
              </div>
            </div>
          </li>
        ))}
      </ol>
      {matching.length > FIRST && (
        <div className="tl-more">
          {matching.length > limit && <button type="button" className="btn" onClick={() => setLimit(limit + 20)}>Show more ({matching.length - limit} older)</button>}
          {limit > FIRST && <button type="button" className="btn ghost" onClick={() => setLimit(FIRST)}>Show less</button>}
        </div>
      )}
    </>
  );
}
