"use client";
// What the rest of the dashboard shows about the Inbox: the number in the menu, and the short list on Today.
import type { ReactNode } from "react";
import { inState, initial, lastOf, long, useSample, YOU } from "./sample-chats";

export function WaitingBadge({ real = 0 }: { real?: number }) {
  const n = real + inState(useSample().chats, "wait").length;
  return n ? <span className="badge" aria-label={`${n} waiting for a reply`}>{n}</span> : null;
}

// `children` is the list of real parents waiting (`real` of them), which must never be hidden by the sample.
export function WaitingBox({ real, children }: { real: number; children: ReactNode }) {
  const { chats, now } = useSample(), wait = inState(chats, "wait"), n = real + wait.length;
  return (
    <section className="panel pc" id="replies" aria-label="Waiting for your reply">
      <header><span>Waiting for your reply <span className={n ? "pc-tag wait" : "pc-tag done"}>{n || "All answered"}</span></span><a href="/dashboard/inbox">Open inbox</a></header>
      {children}
      {wait.length > 0 ? (
        <ul>{wait.slice(0, 3).map((c) => {
          const other = !!c.owner && c.owner !== YOU, since = long(now - lastOf(c).at);
          return (
            <li key={c.id}><a href={`/dashboard/inbox?c=${c.id}`}>
              <span className="av" aria-hidden>{initial(c)}</span>
              <span className="pc-mid"><b>{c.name}{c.child && <small> {c.child}&apos;s parent</small>}</b><span>{lastOf(c).text}</span></span>
              <span className="pc-end"><b>{since ? `Waiting ${since}` : "Waiting, just now"}</b><small>{other ? `${c.owner} is replying` : c.owner ? "Yours" : "No one yet"}</small></span>
              <span className={`btn sm${other ? "" : " primary"}`} aria-hidden>{other ? "View" : "Reply"}</span>
            </a></li>
          );
        })}</ul>
      ) : !real && <p className="pc-none">No one is waiting for you.</p>}
    </section>
  );
}
