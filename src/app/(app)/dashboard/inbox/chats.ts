"use client";
// What the Inbox shows. NOT CONNECTED YET: `chats` is always empty, so every business sees an empty Inbox.
// To connect it, for the signed-in person's own business only (the database rules already keep businesses apart):
//   read     staff_threads (who is with the team, who has it) and messages (what was said), then call showChats()
//   act      the functions marked "connect" in `act` below; each names the database function it needs
// Until then those refuse instead of pretending: nobody should think a reply was sent when it wasn't.
// Once it is connected, change the "not connected" words in Inbox.tsx (NOT_YET) and count the waiting chats in the menu (Shell.tsx).
// Telegram doesn't tell a bot when someone is typing or has read a message, so the Inbox doesn't show either.
import { useSyncExternalStore } from "react";

// every time here is in seconds since 1970; id is the customer's contact id
// msgs needs at least one that isn't a note: someone can be handed to the team before any message is saved, so leave them out or add a line
type Msg = { by: "parent" | "staff" | "note"; text: string; at: number };
export type Chat = { id: string; name: string; child: string; lesson: string; owner: string; keep?: boolean; closed?: { at: number; by: string }; msgs: Msg[] };

export const YOU = "You", HANDOVER = 600, DAY = 86400; // HANDOVER: seconds from "ok" until the bot takes over
export const KEEP = [[1, "24 hours"], [7, "7 days"], [30, "30 days"], [90, "3 months"], [365, "1 year"]] as const; // how long a closed chat can stay in the Inbox, in days
export const QUICK = ["One moment, let me check.", "Yes, that works.", "Sorry, that slot is full.", "Can I call you about this?"];

// Only a short message made of nothing but these words ends a chat: "Ok thanks" does, "Ok, but what time?" doesn't.
const BYE = new Set("ok okay okie k thanks thank you thx ty noted got it great good perfect sure alright cool bye so much very".split(" "));
const isBye = (text: string) => {
  if (text.includes("?")) return false;
  const words = text.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);
  return words.length ? words.length <= 6 && words.every((x) => BYE.has(x)) : /[\u{1F44D}\u{1F64F}\u{1F44C}]/u.test(text);
};

export type ChatState = "wait" | "replied" | "done" | "closed";
export const lastOf = (c: Chat) => c.msgs.filter((m) => m.by !== "note").at(-1)!;
export const stateOf = (c: Chat): ChatState => {
  const last = lastOf(c);
  if (c.closed) return "closed";
  if (last.by === "staff") return "replied";
  if (!c.msgs.some((m) => m.by === "staff") || !isBye(last.text)) return "wait"; // a question still needs an answer, even in a chat that was reopened
  return c.keep ? "replied" : "done";
};
export const long = (s: number) => (s < 60 ? "" : s < 3600 ? `${Math.floor(s / 60)} min` : s < 2 * DAY ? `${Math.floor(s / 3600)} h` : `${Math.floor(s / DAY)} days`);
export const ago = (s: number) => (long(s) ? `${long(s)} ago` : "just now");
export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// One shared copy, so every part of the page changes together.
type Store = { now: number; chats: Chat[]; drafts: Record<string, string>; undoId: string | null; keepDays: number }; // drafts are kept per chat; undoId is the last chat closed
const FIRST: Store = { now: 0, chats: [], drafts: {}, undoId: null, keepDays: 30 };
let state = FIRST, ticking = 0;
const watchers = new Set<() => void>();
const seconds = () => Math.floor(Date.now() / 1000);

function set(patch: Partial<Store>) {
  state = { ...state, ...patch, now: seconds() };
  watchers.forEach((f) => f());
}
export const showChats = (chats: Chat[]) => set({ chats });
export const expired = (chats: Chat[], now: number, days: number) => chats.filter((c) => c.closed && now - c.closed.at >= days * DAY);
// one tick a second while there are chats, for the waiting times and the countdown
function subscribe(f: () => void) {
  watchers.add(f);
  if (!ticking) ticking = window.setInterval(() => { if (state.chats.length) set({}); }, 1000);
  return () => { watchers.delete(f); if (!watchers.size) { window.clearInterval(ticking); ticking = 0; } };
}
export const useChats = () => useSyncExternalStore(subscribe, () => state, () => FIRST);

const connect = (what: string): never => { throw new Error(`The Inbox isn't connected yet: ${what}`); };
export const act = {
  type: (id: string, text: string) => set({ drafts: { ...state.drafts, [id]: text } }),
  dismiss: () => set({ undoId: null }),
  send: (id: string, text: string): void => connect("staff_send_reply"),
  takeOver: (id: string): void => connect("staff_send_reply with p_take_over"),
  close: (id: string): void => connect("staff_close_chat"), // the bot takes over after HANDOVER seconds
  keepOpen: (id: string): void => connect("a function to stop the countdown"),
  undo: (id: string): void => connect("a function to stop the countdown"),
  reopen: (id: string): void => connect("a function to give a closed chat back to staff"),
  keepFor: (keepDays: number): void => connect("a setting for how long closed chats are kept"),
};

export const inState = (chats: Chat[], s: ChatState) => chats.filter((c) => stateOf(c) === s).sort((a, b) => lastOf(a).at - lastOf(b).at); // longest wait first
export const latestClosed = (chats: Chat[]) => inState(chats, "closed").sort((a, b) => b.closed!.at - a.closed!.at);
export const initial = (c: Chat) => c.name.split(" ").at(-1)![0];
