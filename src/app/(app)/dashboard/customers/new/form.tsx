"use client";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { addCustomer, type AddState } from "./actions";

export type Box = { id: string; label: string; type: string; options: string[] };
type Props = { guardian: string | null; client: string; clients: string; team: { id: string; label: string }[]; boxes: Box[]; back: string };

function Section({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <section className="panel addsec">
      <div><h2>{title}</h2><p className="note">{hint}</p></div>
      <div className="addfields">{children}</div>
    </section>
  );
}

export function AddForm({ guardian, client, clients, team, boxes, back }: Props) {
  const [state, action, pending] = useActionState<AddState, FormData>(addCustomer, {});
  const [kids, setKids] = useState([0]);
  const warn = useRef<HTMLDivElement>(null);
  useEffect(() => { if (state.error || state.existing) warn.current?.scrollIntoView({ block: "center" }); }, [state]);
  return (
    // submitted by hand so a warning doesn't wipe what was typed
    <form className="addform" onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); startTransition(() => action(data)); }}>
      <div ref={warn}>
        {state.error && <p className="alert" role="alert">{state.error}</p>}
        {state.existing && <p className="alert" role="alert">Already on file as <b>{state.existing.name}</b>. <a href={`/dashboard/customers/${state.existing.id}`}>Open their page</a></p>}
      </div>

      <Section title={guardian ? `${guardian} details` : "Contact details"} hint="Who you talk to. A phone number lets the bot recognise them.">
        <label className="field wide">Name *<input className="input" name="name" required maxLength={80} autoComplete="off" /></label>
        <label className="field">Phone<input className="input" name="phone" inputMode="tel" maxLength={20} placeholder="9123 4567" autoComplete="off" /></label>
        <label className="field">Email<input className="input" name="email" type="email" maxLength={120} autoComplete="off" /></label>
      </Section>

      {guardian && (
        <Section title={clients} hint={guardian ? "Who attends. Add one row for each. For an adult learning for themselves, add their own name." : "Who attends. Add one row for each."}>
          {kids.map((k) => (
            <div className="kidrow wide" key={k}>
              <label className="field">{client} name<input className="input" name="child_name" maxLength={80} autoComplete="off" /></label>
              <label className="field">Level<input className="input" name="child_level" maxLength={40} placeholder="P5, Sec 2" /></label>
              <label className="field">School<input className="input" name="child_school" maxLength={80} /></label>
              {kids.length > 1 && <button type="button" className="btn sm danger" onClick={() => setKids(kids.filter((x) => x !== k))}>Remove</button>}
            </div>
          ))}
          {kids.length < 10 && <div className="wide"><button type="button" className="btn sm" onClick={() => setKids([...kids, Math.max(...kids) + 1])}>+ Add another {client.toLowerCase()}</button></div>}
        </Section>
      )}

      <Section title="About them" hint="Helps your team sort and follow up.">
        <label className="field">How did they find you?
          <select className="input" name="source" defaultValue=""><option value="">Not sure</option><option value="walk_in">Walked in</option><option value="phone">Phoned</option><option value="referral">Referred</option><option value="web">Website</option><option value="other">Other</option></select>
        </label>
        <label className="field">Status
          <select className="input" name="status" defaultValue="active"><option value="active">Active</option><option value="paused">Paused</option><option value="left">Left</option></select>
        </label>
        {team.length > 0 && (
          <label className="field">Account owner
            <select className="input" name="assigned_to" defaultValue=""><option value="">Unassigned</option>{team.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
          </label>
        )}
        <label className="field">Tags<input className="input" name="tags" maxLength={200} placeholder="VIP, trial" /></label>
      </Section>

      {boxes.length > 0 && (
        <Section title="Additional details" hint="Your business's custom fields.">
          {boxes.map((b) => (
            <label className="field" key={b.id}>{b.label}
              {b.type === "select" || b.type === "checkbox" ? (
                <select className="input" name={`f_${b.id}`} defaultValue="">
                  <option value="">Not answered</option>
                  {b.type === "checkbox" ? <><option value="true">Yes</option><option value="false">No</option></> : b.options.map((o) => <option key={o}>{o}</option>)}
                </select>
              ) : <input className="input" name={`f_${b.id}`} type={b.type === "number" ? "number" : b.type === "date" ? "date" : "text"} step={b.type === "number" ? "any" : undefined} maxLength={500} />}
            </label>
          ))}
        </Section>
      )}

      <Section title="Notes and consent" hint="Everyone who can open this customer can read the notes.">
        <label className="field wide">Health and allergies<input className="input" name="health" maxLength={2000} placeholder="e.g. allergic to peanuts" /></label>
        <label className="field wide">Note for the team<textarea className="input" name="note" rows={3} maxLength={2000} placeholder="e.g. prefers weekday afternoons" /></label>
        <label className="check wide"><input type="checkbox" name="marketing_ok" /> They agreed to receive promotions and news</label>
      </Section>

      <div className="addbar">
        <span className="note">Only the name is required.</span>
        <a className="btn" href={back}>Cancel</a>
        <button className="btn primary" type="submit" disabled={pending}>{pending ? "Saving..." : "Add customer"}</button>
      </div>
    </form>
  );
}
