"use client";
// What the Inbox shows, and its buttons, connected to the database (kopilabs-website#52):
//   read     page.tsx reads the chats for the business the signed-in person has open (load.ts: staff_threads, messages, the child and
//            their next lesson) and Inbox.tsx hands them over with showChats; the page reads again every 10 seconds and after
//            every button, so new messages and a colleague's replies show up
//   act      each button calls actions.ts, which calls the database function named beside it below
// When the bot takes over is the database's call, so the page and the bot always agree: "Finished" and the parent's goodbye after
// a staff reply ("Ok thanks"; its inbox_is_bye rule) both set `ends`. The page only counts down.
// Telegram doesn't tell a bot when someone is typing or has read a message, so the Inbox doesn't show either.
import { useSyncExternalStore } from "react";
import { closeChat, keepChatOpen, reopenChat, sendReply, setKeepDays, type Done } from "./actions";
import { DAY, lastOf, stateOf, type Chat, type ChatState } from "./shape";

export { DAY, HANDOVER, KEEP, YOU, lastOf, stateOf, type Chat, type ChatState } from "./shape";
export const QUICK = ["One moment, let me check.", "Yes, that works.", "Sorry, that slot is full.", "Can I call you about this?"];

export const long = (s: number) => (s < 60 ? "" : s < 3600 ? `${Math.floor(s / 60)} min` : s < 2 * DAY ? `${Math.floor(s / 3600)} h` : `${Math.floor(s / DAY)} days`);
export const ago = (s: number) => (long(s) ? `${long(s)} ago` : "just now");
export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// One shared copy, so every part of the page changes together. drafts are kept per chat; undoId is the last chat finished;
// taking: chats whose next reply takes them from a colleague; error: the last refusal, in words; business: the one these chats
// are from, sent with every button only so the server can refuse a tab left on another business (actions.ts).
// tried: replies that got no answer back (the connection dropped), by chat: the words, and the time of the last staff message before them.
// offline: the last look for new messages couldn't reach us.
type Store = { now: number; chats: Chat[]; drafts: Record<string, string>; undoId: string | null; keepDays: number;
  taking: Record<string, boolean>; error: string | null; busy: boolean; sending: boolean; business: string;
  me: string; tried: Record<string, { text: string; after: number }>; offline: boolean };
const FIRST: Store = { now: 0, chats: [], drafts: {}, undoId: null, keepDays: 30, taking: {}, error: null, busy: false, sending: false, business: "", me: "", tried: {}, offline: false };
let state = FIRST, ticking = 0, reload = () => {};
const watchers = new Set<() => void>();
const seconds = () => Math.floor(Date.now() / 1000);

function set(patch: Partial<Store>) {
  state = { ...state, ...patch, now: seconds() };
  watchers.forEach((f) => f());
}
// Half-written replies are also kept in this browser tab, for this person in this business, so a page that reloads doesn't lose them.
const boxKey = (business: string, me: string) => `inbox-drafts:${business}:${me}`;
function setDrafts(drafts: Record<string, string>, more: Partial<Store> = {}) {
  set({ drafts, ...more });
  try { window.sessionStorage.setItem(boxKey(state.business, state.me), JSON.stringify(drafts)); } catch { /* no storage: only a reload loses them */ }
}
function savedDrafts(business: string, me: string): Record<string, string> {
  try { return Object.fromEntries(Object.entries(JSON.parse(window.sessionStorage.getItem(boxKey(business, me)) ?? "{}")).filter((x): x is [string, string] => typeof x[1] === "string")); } catch { return {}; }
}
const lastStaff = (c?: Chat) => (c ? c.msgs.filter((m) => m.by === "staff").at(-1)?.at ?? c.msgs[0].at - 1 : 0);
export function showChats(chats: Chat[], keepDays: number, business: string, me: string) {
  const same = business === state.business && me === state.me;
  set({ chats, keepDays, business, me, offline: false, ...(same ? {} : { drafts: savedDrafts(business, me), tried: {}, taking: {}, undoId: null, error: null }) });
  // a reply that got no answer back turns out to be here: it was sent, so take it out of the box
  for (const [id, t] of Object.entries(state.tried)) {
    if (!chats.find((c) => c.id === id)?.msgs.some((m) => m.by === "staff" && m.at > t.after && m.text === t.text)) continue;
    const draft = state.drafts[id] ?? "", rest = draft === t.text ? "" : draft.startsWith(t.text + "\n") ? draft.slice(t.text.length + 1) : draft;
    setDrafts(rest ? { ...state.drafts, [id]: rest } : without(state.drafts, id), { tried: without(state.tried, id), taking: without(state.taking, id), error: null });
  }
}
export const whenChanged = (f: () => void) => { reload = f; }; // how to read the chats again (Inbox.tsx: router.refresh)
// Reads the chats again, but first checks that we can be reached: Next.js turns a failed refresh into a full page load, which on a
// dropped connection swaps the Inbox for the browser's "no internet" page.
export async function readAgain() {
  const up = navigator.onLine && await fetch("/favicon.svg", { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(5000) }).then(() => true, () => false);
  if (up) reload(); else set({ offline: true });
}
export const expired = (chats: Chat[], now: number, days: number) => chats.filter((c) => c.closed && now - c.closed.at >= days * DAY);
// one tick a second while there are chats, for the waiting times and the countdown
function subscribe(f: () => void) {
  watchers.add(f);
  if (!ticking) ticking = window.setInterval(() => { if (state.chats.length) set({}); }, 1000);
  return () => { watchers.delete(f); if (!watchers.size) { window.clearInterval(ticking); ticking = 0; } };
}
export const useChats = () => useSyncExternalStore(subscribe, () => state, () => FIRST);

function without<T>(o: Record<string, T>, id: string): Record<string, T> {
  const rest = { ...o };
  delete rest[id];
  return rest;
}
// Runs one button: shows its refusal if there is one, then reads the chats again either way.
async function call(job: Promise<Done>, then: Partial<Store> = {}): Promise<Done> {
  set({ busy: true });
  const done = await job.catch((): Done => ({ error: "That didn't go through. Check your connection and try again.", lost: true }));
  set(done.error ? { busy: false, error: done.error } : { busy: false, error: null, ...then });
  void readAgain();
  return done;
}
export const act = {
  type: (id: string, text: string) => setDrafts({ ...state.drafts, [id]: text }),
  dismiss: () => set({ undoId: null, error: null }),
  send: async (id: string, text: string) => { // staff_send_reply; a second press (or Enter) while one is going does nothing
    if (state.busy) return;
    const before = state.tried[id], again = before?.text === text;
    const after = again ? before.after : lastStaff(state.chats.find((c) => c.id === id)), business = state.business;
    setDrafts(without(state.drafts, id)); // the box empties now, so what is typed while this one goes is a new reply
    set({ sending: true });
    const done = await call(sendReply(business, id, text, !!state.taking[id], again ? after : null));
    set({ sending: false });
    if (state.business !== business) return;
    if (!done.error) return set({ taking: without(state.taking, id), tried: without(state.tried, id) });
    // not sent: back in the box, above anything typed since
    setDrafts({ ...state.drafts, [id]: [text, state.drafts[id]].filter(Boolean).join("\n") },
      done.lost ? { tried: { ...state.tried, [id]: { text, after } }, error: "The connection dropped, so that may not have been sent. Press Send again: the same words won't go twice." } : {});
  },
  takeOver: (id: string) => set({ taking: { ...state.taking, [id]: true } }), // the next reply is staff_send_reply with p_take_over
  close: (id: string) => call(closeChat(state.business, id), { undoId: id }), // staff_close_chat: the bot takes over after HANDOVER seconds
  keepOpen: (id: string) => call(keepChatOpen(state.business, id)), // staff_keep_open
  undo: (id: string) => call(keepChatOpen(state.business, id), { undoId: null }), // staff_keep_open
  reopen: (id: string) => call(reopenChat(state.business, id)), // staff_reopen_chat
  keepFor: (keepDays: number) => call(setKeepDays(state.business, keepDays), { keepDays }), // staff_set_inbox_keep_days (display only)
};

export const inState = (chats: Chat[], s: ChatState) => chats.filter((c) => stateOf(c) === s).sort((a, b) => lastOf(a).at - lastOf(b).at); // longest wait first
export const latestClosed = (chats: Chat[]) => inState(chats, "closed").sort((a, b) => b.closed!.at - a.closed!.at);
export const initial = (c: Chat) => c.name.split(" ").at(-1)![0];
