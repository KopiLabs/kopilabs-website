"use client";
// The invite form: pick a role by what it can do, then get a link to send. The link is shown once, here, never in the address bar.
import { useActionState, useState } from "react";
import { createInvite, type InviteState } from "../team-actions";
import { Submit } from "../../Busy";

type Role = "admin" | "front_desk" | "provider";
const ROLES: { id: Role; name: string; what: string }[] = [
  { id: "admin", name: "Admin", what: "Runs the business with you. Everything except billing." },
  { id: "front_desk", name: "Front desk", what: "Looks after customers and bookings. No settings or money." },
  { id: "provider", name: "Staff", what: "Sees only their own schedule and customers." },
];

export function InviteForm({ canInviteAdmin, tutors, tutorWord }: { canInviteAdmin: boolean; tutors: { id: string; name: string }[]; tutorWord: string }) {
  const [state, action] = useActionState<InviteState, FormData>(createInvite, null);
  const [role, setRole] = useState<Role>("front_desk");
  const [copied, setCopied] = useState(false);
  if (state?.link) {
    return (
      <div className="pbody invite-done">
        <b>Invite ready for {state.email}</b>
        <p className="note">Send this link to them yourself, for example on WhatsApp. It works once, only for that email, and expires in 7 days. We don&apos;t show it again.</p>
        <div className="linkbox">
          <input className="input" readOnly value={state.link} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="btn primary" onClick={async () => { await navigator.clipboard.writeText(state.link!); setCopied(true); }}>{copied ? "Copied" : "Copy link"}</button>
        </div>
        <div><a className="btn" href="/dashboard/team">Done</a></div>
      </div>
    );
  }
  return (
    <form action={action} className="pbody stack" onReset={(e) => e.preventDefault() /* keep the role and email after a mistake */}>
      {state?.error && <div className="alert-bar" role="alert">{state.error}</div>}
      <label className="note">Their email
        <input className="input" name="email" type="email" required maxLength={200} defaultValue={state?.email ?? ""} placeholder="name@example.com" />
      </label>
      <fieldset className="rolecards">
        <legend className="note">What will they do?</legend>
        {ROLES.filter((r) => r.id !== "admin" || canInviteAdmin).map((r) => (
          <label key={r.id} className={`rolecard${role === r.id ? " on" : ""}`}>
            <input type="radio" name="role" value={r.id} checked={role === r.id} onChange={() => setRole(r.id)} />
            <b>{r.name}</b><span>{r.what}</span>
          </label>
        ))}
      </fieldset>
      {role === "provider" && (
        <label className="note">Which {tutorWord.toLowerCase()} are they?
          <select className="input" name="provider" defaultValue="">
            <option value="">Not linked yet</option>
            {tutors.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <span className="note">This is what lets customers book them, and shows them their own schedule.</span>
        </label>
      )}
      <div><Submit className="btn primary">Create invite link</Submit></div>
    </form>
  );
}
