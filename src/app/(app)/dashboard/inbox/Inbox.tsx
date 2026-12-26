"use client";
// The Inbox: every parent who asked for a person, on one page. Chats on the left, the open one beside it. The chats come from
// page.tsx (load.ts) and are read again every 10 seconds; the buttons are in chats.ts.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { act, ago, expired, inState, initial, KEEP, lastOf, long, mmss, QUICK, latestClosed, showChats, stateOf, useChats, readAgain, whenChanged, YOU, type Chat } from "./chats";
import { REPLY_MAX } from "./shape";

const onLaptop = () => window.matchMedia("(min-width: 761px)").matches;
const TABS = [["open", "Open"], ["yours", "Yours"], ["closed", "Closed"]] as const;
type Tab = (typeof TABS)[number][0];
const Icon = ({ d }: { d: string }) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;
const EMPTY: Record<Tab, string> = { open: "No open chats. When someone asks the bot for a person, they show here.", yours: "You aren't answering anyone right now.", closed: "No closed chats." };

// at: the server's time when it read the chats, so the first paint (before the clock ticks here) shows the right times;
// canReply: replies from the Inbox are switched on (Settings > Bot and FAQ); owner: may switch them on; me: this login, for its drafts;
// messagesHere: the customers' messages are saved here (else each chat says so: they only reach staff who are on Telegram);
// business: the open business these chats are from (page.tsx, getHub), so a button pressed here can't save to another one
export function Inbox({ first, canSet, canReply, owner, me, chats, keepDays, messagesHere, at, business }: { first: string | null; canSet: boolean; canReply: boolean; owner: boolean; me: string; chats: Chat[]; keepDays: number; messagesHere: boolean; at: number; business: string }) {
  const { now: ticked, drafts, undoId, taking, error, busy, sending, offline } = useChats(), now = ticked || at;
  const router = useRouter();
  const [openId, setOpenId] = useState(first);
  const [tab, setTab] = useState<Tab>("open");
  const [find, setFind] = useState("");
  const [shorter, setShorter] = useState<number | null>(null); // a shorter time to keep chats, waiting for a yes because it clears some
  const root = useRef<HTMLElement>(null), msgs = useRef<HTMLDivElement>(null), input = useRef<HTMLTextAreaElement>(null);

  const wait = inState(chats, "wait"), open = [...wait, ...inState(chats, "replied"), ...inState(chats, "done")];
  const lists: Record<Tab, Chat[]> = { open, yours: open.filter((c) => c.owner === YOU), closed: latestClosed(chats) };
  const term = find.trim().toLowerCase();
  const shown = lists[tab].filter((c) => !term || [c.name, c.child, ...c.msgs.map((m) => m.text)].some((x) => x.toLowerCase().includes(term)));
  const nextFor = (id: string | null) => wait.find((c) => c.id !== id && (!c.owner || c.owner === YOU)); // not one a colleague is answering

  const chat = chats.find((c) => c.id === openId), state = chat && stateOf(chat), draft = chat ? drafts[chat.id] ?? "" : "";
  const theirs = !!chat && !!chat.owner && chat.owner !== YOU && !taking[chat.id]; // someone else is answering
  // a WhatsApp customer: replied to and closed from the Telegram alert for now (the Inbox can't reach WhatsApp yet)
  const count = chat?.msgs.length ?? 0, canAct = !!chat && state !== "closed" && !theirs && !chat.whatsapp, canType = canAct && canReply;
  const [when, subject, tutor] = chat?.lesson.split(", ") ?? [];
  const next = nextFor(openId), undone = chats.find((c) => c.id === undoId);
  // until customers' messages are saved here, we can't tell if someone we replied to has written back
  const unsure = messagesHere ? 0 : inState(chats, "replied").length;
  const left = chat && state === "done" ? Math.max(0, (chat.ends ?? now) - now) : 0;

  useEffect(() => { showChats(chats, keepDays, business, me); }, [chats, keepDays, business, me]);
  // read the chats again after every button, and every 10 seconds while the page is in view
  useEffect(() => {
    whenChanged(() => router.refresh());
    const t = window.setInterval(() => { if (document.visibilityState === "visible") void readAgain(); }, 10000);
    return () => window.clearInterval(t);
  }, [router]);

  // on a laptop, start with whoever has waited longest; a phone starts with the list
  const start = nextFor(null)?.id ?? null, started = useRef(false);
  useEffect(() => { if (now && !started.current) { started.current = true; if (openId === null && onLaptop()) setOpenId(start); } }, [now, openId, start]);
  useEffect(() => { msgs.current?.scrollTo({ top: msgs.current.scrollHeight }); }, [openId, count, state]);
  // on a phone the keyboard would cover the message before it is read, so there it waits for a tap
  useEffect(() => { if (canType && onLaptop()) input.current?.focus({ preventScroll: true }); }, [openId, canType]);
  // the box grows with what is typed
  useEffect(() => { const el = input.current; if (el) { el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight + 2, 180)}px`; } }, [draft, openId, canType]);

  const back = () => { const id = openId; setOpenId(null); root.current?.querySelector<HTMLElement>(`[data-chat="${id}"]`)?.focus(); };
  const finish = (c: Chat) => { act.close(c.id); setOpenId(onLaptop() ? nextFor(c.id)?.id ?? null : null); };
  const send = (c: Chat) => { if (draft.trim() && !busy) act.send(c.id, draft.trim()); };

  const keepFor = (days: number) => { if (expired(chats, now, days).length) setShorter(days); else { act.keepFor(days); setShorter(null); } };
  const lost = shorter === null ? 0 : expired(chats, now, shorter).length, keepName = KEEP.find(([d]) => d === keepDays)![1];

  const row = (c: Chat) => {
    const s = stateOf(c), last = lastOf(c), typed = (drafts[c.id] ?? "").trim();
    const who = c.owner === YOU ? "Yours" : c.owner ? `${c.owner} is replying` : "No one yet";
    const status = s === "wait" ? `Waiting for reply, ${who.replace(/^N/, "n").replace(/^Y/, "y")}` : s === "replied" ? (messagesHere ? "Replied, waiting for them" : "Replied. New messages don't show here yet") : s === "done" ? `${c.bye ? "Looks finished" : "Finished"}, bot takes over in ${mmss(Math.max(0, (c.ends ?? now) - now))}`
      : c.closed!.by ? `Closed by ${c.closed!.by === YOU ? "you" : c.closed!.by}` : "Closed, the bot is answering them";
    return (
      <li key={c.id}><button type="button" className={s} data-chat={c.id} aria-pressed={c.id === openId} onClick={() => setOpenId(c.id)}>
        <span className="av" aria-hidden>{initial(c)}</span>
        <span className="ib-name"><b>{c.name}</b>{" "}{c.child && <small>{c.child}&apos;s parent</small>}</span>
        <time>{long(now - (c.closed?.at ?? last.at)) || "Now"}</time>
        <span className="ib-said">{typed && s !== "closed" ? <><em>Draft:</em> {typed}</> : <>{last.by === "staff" && `${c.owner || "Our team"}: `}{last.text}</>}</span>
        <small className="ib-status">{status}</small>
      </button></li>
    );
  };

  return (
    <section className={`pc ib${chat ? " reading" : ""}`} ref={root} aria-label="Inbox">
      {busy && !sending && <i className="kopi page" />}
      <div className="ib-list">
        <div className="ib-tools">
          <input className="input" type="search" placeholder="Search name or message" aria-label="Search chats" value={find} onChange={(e) => setFind(e.target.value)} />
          <div className="ib-tabs" role="group" aria-label="Which chats to show">{TABS.map(([id, label]) => <button type="button" key={id} aria-pressed={tab === id} onClick={() => { setTab(id); setShorter(null); }}>{label} <span>{lists[id].length}</span></button>)}</div>
        </div>
        {tab === "closed" && (
          <div className="ib-keep">
            {canSet ? <label>Show closed chats for <select className="input" value={shorter ?? keepDays} onChange={(e) => keepFor(Number(e.target.value))}>{KEEP.map(([d, name]) => <option key={d} value={d}>{name}</option>)}</select></label> : <p>Closed chats show here for {keepName}.</p>}
            {shorter !== null && (
              <div role="alert"><p>This hides {lost} {lost === 1 ? "chat" : "chats"}. Older closed chats are hidden, not deleted.</p>
                <button type="button" className="btn sm" onClick={() => { act.keepFor(shorter); setShorter(null); }}>Hide {lost === 1 ? "it" : "them"}</button><button type="button" className="btn sm" onClick={() => setShorter(null)}>Cancel</button></div>
            )}
          </div>
        )}
        {undone && stateOf(undone) === "done" && (
          <div className="pc-said" role="status"><span>{undone.name}&apos;s chat is finished. The bot takes over {/* the ticking time would be read out every second */}<span className="vh">within 10 minutes</span><span aria-hidden>in {mmss(Math.max(0, (undone.ends ?? now) - now))}</span>.</span>
            <button type="button" className="btn sm" onClick={() => { act.undo(undone.id); setOpenId(undone.id); }}>Undo</button><button type="button" className="btn sm" onClick={act.dismiss}>Dismiss</button></div>
        )}
        {offline && <div className="pc-said" role="status"><span>No connection. New messages will show when it&apos;s back.</span></div>}
        {error && <div className="pc-said" role="alert"><span>{error}</span><button type="button" className="btn sm" onClick={act.dismiss}>Dismiss</button></div>}
        {shown.length ? <ul>{shown.map(row)}</ul> : <p className="pc-none">{term ? `Nothing found for “${find.trim()}”.` : EMPTY[tab]}</p>}
      </div>

      {!chat ? <div className="ib-pick"><Icon d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />
        <b>{wait.length ? "Pick a chat to read it" : unsure ? "No new requests" : "All answered"}</b><p>{wait.length ? `${wait.length} waiting for a reply` : unsure ? `${unsure === 1 ? "1 chat you replied to is" : `${unsure} chats you replied to are`} still open. If they write back, it doesn't show here yet. It goes to your Telegram staff chat, if you have one.` : "No one is waiting for you."}</p></div> : (
        <>
          <div className="ib-chat" onKeyDown={(e) => { if (e.key === "Escape" && !onLaptop()) back(); }}>
            <div className="ib-top">
              <button type="button" className="btn ib-back" onClick={back}>Back</button>
              <div><h2>{chat.name}</h2><small>{chat.child ? `${chat.child}'s parent` : "New enquiry"}</small>
                {chat.phone && <a className="ib-tel" href={`tel:${chat.phone.replace(/[^\d+]/g, "")}`} aria-label={`Call ${chat.name}, ${chat.phone}`}>{chat.phone}</a>}</div>
              {canAct && state !== "done" && <button type="button" className="btn ib-close" title="The bot answers this parent again in 10 minutes" onClick={() => finish(chat)}>Close chat</button>}
              {next && <button type="button" className="btn ib-next" onClick={() => setOpenId(next.id)}>Next: {next.name}</button>}
            </div>
            <p className="ib-ctx">{chat.lesson ? <><span>Next lesson</span> {chat.lesson}</> : chat.noLessons ? "Lessons didn't load. Refresh to try again." : "No lessons booked yet"}</p>
            {!messagesHere && <p className="ib-ctx ib-note">Their messages aren&apos;t saved here yet. They go to your Telegram staff chat, if you have one.</p>}
            <div className="pc-msgs" ref={msgs} aria-live="polite" tabIndex={0} aria-label="Messages">
              {chat.msgs.map((m, i) => (
                <div key={i} className={m.by}><p>{m.text}</p>
                  {m.by !== "note" && chat.msgs[i + 1]?.by !== m.by && <small>{m.by === "staff" ? `Passed to the bot ${ago(now - m.at)}` : ago(now - m.at)}</small>}</div>
              ))}
            </div>
            {state === "closed" ? (
              <div className="pc-own"><p>{chat.closed!.by ? `Closed by ${chat.closed!.by === YOU ? "you" : chat.closed!.by}, ${ago(now - chat.closed!.at)}. The bot is answering this parent.` : `Closed ${ago(now - chat.closed!.at)}, the bot is answering them.`}</p>
                {chat.whatsapp ? <p>On WhatsApp: the Inbox can&apos;t reply there yet, so it can&apos;t be reopened here.</p>
                  : !canReply ? <p>Replies from the Inbox are off, so it can&apos;t be reopened here.</p>
                  : <button type="button" className="btn primary" onClick={() => { act.reopen(chat.id); setTab("open"); }}>Reopen and reply</button>}</div>
            ) : chat.whatsapp ? (
              <div className="pc-own"><p>On WhatsApp: the Inbox can&apos;t reply there yet. Reply from the Telegram alert, if your team gets one.</p></div>
            ) : theirs && canReply ? (
              <div className="pc-own"><p>{chat.owner} is answering this parent.</p>
                <button type="button" className="btn" onClick={() => act.takeOver(chat.id)}>Take over from {chat.owner}</button></div>
            ) : (
              <>
                {state === "done" && !theirs && <div className="pc-bar"><span>{chat.bye ? "Looks finished." : "Finished."} The bot takes over in {mmss(left)}.</span><button type="button" className="pc-link" onClick={() => act.keepOpen(chat.id)}>Keep open</button></div>}
                {!canReply ? (
                  <div className="pc-own"><p>Replies from the Inbox are off. {owner ? "Turn them on" : "Ask the owner to turn them on"}, or reply from the Telegram alert if your team gets one.</p>
                    {owner && <a className="btn" href="/dashboard/settings?s=bot#replies">Turn on in Settings</a>}</div>
                ) : <form onSubmit={(e) => { e.preventDefault(); send(chat); }}>
                  {!draft && state === "wait" && <div className="pc-quick" role="group" aria-label="Quick replies. You can edit before sending.">{QUICK.map((q) => <button type="button" key={q} onClick={() => { act.type(chat.id, q); input.current?.focus(); }}>{q}</button>)}</div>}
                  <div className="pc-write">
                    <textarea ref={input} rows={2} aria-label={`Reply to ${chat.name}`} placeholder={`Reply to ${chat.name}. They get it in their chat with us.`} maxLength={REPLY_MAX} value={draft} onChange={(e) => act.type(chat.id, e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && onLaptop()) { e.preventDefault(); send(chat); } }} />
                    <button className="btn primary" type="submit" data-busy={sending || undefined} aria-busy={sending || undefined} disabled={!draft.trim() || busy}>Send</button>
                  </div>
                </form>}
              </>
            )}
          </div>
          <aside className="ib-about" aria-label={`About ${chat.name}`}>
            <div className="ib-who">
              <span className="av" aria-hidden>{(chat.child || chat.name.split(" ").at(-1)!)[0]}</span>
              <div><h3>{chat.child || chat.name}</h3><small>{chat.child ? `${chat.name}'s child` : "Not a customer yet"}</small></div>
            </div>
            <dl>
              <div><Icon d="M8 2v4M16 2v4M3 9h18M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" /><dt>Next lesson</dt>
                <dd><b>{when || (chat.noLessons ? "Didn't load" : "None booked")}</b>{subject && <small>{subject}{tutor ? ` with ${tutor}` : ""}</small>}</dd></div>
              <div><Icon d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" /><dt>Why they need you</dt><dd><b>{chat.msgs[0].text}</b></dd></div>
              <div><Icon d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" /><dt>In charge</dt>
                <dd><b>{chat.owner || "No one yet"}</b>{!chat.owner && canReply && <small>Reply to take this chat</small>}</dd></div>
            </dl>
          </aside>
        </>
      )}
    </section>
  );
}
