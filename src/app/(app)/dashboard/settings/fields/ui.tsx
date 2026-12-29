"use client";
// "Add a box", one plain question at a time, with a live preview of how it will look on a customer's page.
import { useState } from "react";
import { addField } from "../../field-actions";
import { Submit } from "../../../Busy";

const KINDS = [
  { id: "text", name: "Words", eg: "Hilltop Primary" },
  { id: "number", name: "A number", eg: "42" },
  { id: "date", name: "A date", eg: "14 / 03 / 2016" },
  { id: "select", name: "Pick from a list", eg: "Small ▾" },
  { id: "checkbox", name: "Yes or no", eg: "Yes / No" },
];
const IDEAS: Record<string, [string, string, string?][]> = {
  tuition: [["School", "text"], ["Birthday", "date"], ["Best time to call", "select", "Morning\nAfternoon\nEvening"], ["Has a sibling here", "checkbox"]],
  salon: [["Hair type", "select", "Straight\nWavy\nCurly\nCoily"], ["Birthday", "date"], ["Preferred stylist", "text"], ["Patch test done", "checkbox"]],
  other: [["Birthday", "date"], ["Company", "text"], ["How they found us", "select", "Friend\nSearch\nSocial media\nWalked past"], ["Has visited before", "checkbox"]],
};

export function AddBox({ template, used }: { template: string; used: string[] }) {
  const [label, setLabel] = useState("");
  const [type, setType] = useState("text");
  const [options, setOptions] = useState("");
  const [who, setWho] = useState("everyone");
  const ideas = (IDEAS[template] ?? IDEAS.other).filter(([n]) => !used.includes(n.toLowerCase()));
  const list = options.split(/\n|,/).map((s) => s.trim()).filter(Boolean);
  const taken = used.includes(label.trim().toLowerCase());
  return (
    <form action={addField} className="addbox">
      {ideas.length > 0 && (
        <div className="ideas">
          <span className="note">Suggestions:</span>
          {ideas.map(([n, t, o]) => <button type="button" className="chip" key={n} onClick={() => { setLabel(n); setType(t); setOptions(o ?? ""); }}>+ {n}</button>)}
        </div>
      )}
      <label className="q"><b>1. What do you want to remember about your customers?</b>
        <input className="input" name="label" value={label} maxLength={40} required placeholder="e.g. Birthday" onChange={(e) => setLabel(e.target.value)} />
        {taken && <span className="warn">A field called {label.trim()} already exists.</span>}
      </label>
      <fieldset className="q"><legend><b>2. How will you fill it in?</b></legend>
        <div className="kinds">
          {KINDS.map((k) => (
            <label key={k.id} className={`rolecard${type === k.id ? " on" : ""}`}>
              <input type="radio" name="type" value={k.id} checked={type === k.id} onChange={() => setType(k.id)} />
              <b>{k.name}</b><span>{k.eg}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {type === "select" && (
        <label className="q"><b>What are the choices?</b><span className="note">One per line, at least two.</span>
          <textarea className="input" name="options" rows={4} value={options} onChange={(e) => setOptions(e.target.value)} placeholder={"Small\nMedium\nLarge"} />
        </label>
      )}
      <fieldset className="q"><legend><b>{type === "select" ? "4" : "3"}. Who should see it?</b></legend>
        <label className="radio"><input type="radio" name="who" value="everyone" checked={who === "everyone"} onChange={() => setWho("everyone")} /> Everyone on the team</label>
        <label className="radio"><input type="radio" name="who" value="not_staff" checked={who === "not_staff"} onChange={() => setWho("not_staff")} /> Owner, admin and front desk only</label>
      </fieldset>
      <div className="preview" aria-live="polite">
        <span className="note">How it will look on a customer&apos;s page</span>
        <label className="note">{label.trim() || "Field name"}
          {type === "select" ? <select className="input">{["Choose…", ...list].map((o, i) => <option key={i}>{o}</option>)}</select>
            : type === "checkbox" ? <select className="input"><option>Not answered</option><option>Yes</option><option>No</option></select>
            : <input className="input" type={type} readOnly tabIndex={-1} />}
        </label>
      </div>
      <div><Submit className="btn primary" disabled={!label.trim() || taken || (type === "select" && list.length < 2)}>Add field</Submit></div>
    </form>
  );
}
