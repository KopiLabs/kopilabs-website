"use client";
// The reset email lands here with a one-time key after the "#" in the address, so it works in any browser or on any phone.
// Browsers never send the part after "#" to a server; it is taken off the address straight away and only sent with the new password.
import { useActionState, useEffect, useState } from "react";
import { setPassword } from "../actions";

const MESSAGES: Record<string, string> = {
  short: "Pick a password with at least 8 characters.",
  weak: "That password is too easy to guess. Try a longer one.",
  same: "That's already your password, so you can log in with it. Or pick a new one.",
  link: "This link has expired or was already used. Ask for a new one.",
  failed: "We couldn't change the password. Please try again.",
};

type Key = { access: string; refresh: string; email: string };

// Whose password it is, so nobody sets one for an account they didn't expect.
function emailIn(token: string) {
  try {
    return String(JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).email ?? "");
  } catch {
    return "";
  }
}

export function ResetForm({ signedInAs }: { signedInAs: string }) {
  const [state, action, saving] = useActionState(setPassword, null);
  const [key, setKey] = useState<Key | null>(null);
  const [checked, setChecked] = useState(false);
  const [badLink, setBadLink] = useState(false);

  useEffect(() => {
    const h = new URLSearchParams(window.location.hash.slice(1));
    const access = h.get("access_token") ?? "";
    const refresh = h.get("refresh_token") ?? "";
    if (access && refresh) setKey({ access, refresh, email: emailIn(access) });
    else if (h.get("error") || new URLSearchParams(window.location.search).get("error")) setBadLink(true);
    if (window.location.hash || window.location.search) window.history.replaceState(null, "", "/reset");
    setChecked(true);
  }, []);

  if (!checked) return <p className="sub">Checking your link…</p>;

  if (badLink || state?.e === "link" || (!key && !signedInAs))
    return (
      <>
        <h1>Set a new password</h1>
        <div className="alert" role="alert">{MESSAGES.link}</div>
        <a className="btn primary block" href="/forgot">Send me a new link</a>
        <p className="auth-foot">
          <a href="/login">Back to log in</a>
        </p>
      </>
    );

  const email = key ? key.email : signedInAs;
  return (
    <form action={action}>
      <h1>Set a new password</h1>
      <p className="sub">{email ? `For ${email}. ` : ""}At least 8 characters.</p>
      {state && <div className="alert" role="alert">{MESSAGES[state.e]}</div>}
      {key && <input type="hidden" name="access" value={key.access} />}
      {key && <input type="hidden" name="refresh" value={key.refresh} />}
      <input type="hidden" name="username" autoComplete="username" value={email} readOnly />
      <div className="field">
        <label htmlFor="password">New password</label>
        <input className="input" id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
      </div>
      <button className="btn primary block" type="submit" disabled={saving}>{saving ? "Saving…" : "Save password"}</button>
      {state?.e === "same" && (
        <p className="auth-foot">
          <a href="/login">Log in instead</a>
        </p>
      )}
    </form>
  );
}
