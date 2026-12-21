"use client";
// SAMPLE ONLY: made-up parents for trying out the Inbox. Nothing is saved to the database or sent to anyone; it is kept in this
// browser tab so the Inbox, the menu and Today agree, and "Start again" resets it. Shown on our own computers only (src/lib/sample.ts).
// Still needed for real: a database function to save a reply and close a chat, and the bot sending the reply on Telegram.
// Telegram doesn't tell a bot when someone is typing or has read a message, so the Inbox doesn't show either.
import { useSyncExternalStore } from "react";

// every time here is in seconds since the sample started, so anything from before then is below zero
type Msg = { by: "parent" | "staff" | "note"; text: string; at: number };
export type Chat = { id: number; name: string; child: string; lesson: string; owner: string; keep?: boolean; closed?: { at: number; by: string }; msgs: Msg[]; next: string[] };

export const YOU = "You", HANDOVER = 600, DAY = 86400; // HANDOVER: seconds from "ok" until the bot takes over
export const KEEP = [[1, "24 hours"], [7, "7 days"], [30, "30 days"], [90, "3 months"], [365, "1 year"]] as const; // how long a closed chat can stay in the Inbox, in days
const note = (text: string, at: number): Msg => ({ by: "note", text, at });
const START: Chat[] = [
  { id: 1, name: "Mrs Lee", child: "Ryan", lesson: "Sat 10 am, Primary Maths, Ms Tan", owner: "", msgs: [note("Asked to talk to a person", -725), { by: "parent", text: "Hi, can my son switch from Saturday to a weekday class?", at: -720 }], next: ["Is Wednesday at 4 pm free?", "Ok, thank you!"] },
  { id: 2, name: "Mr Kumar", child: "Anika", lesson: "Today 5 pm, Secondary Science, Mr Lim", owner: "Mei", msgs: [note("Wants to change a booking after the cut-off", -245), { by: "parent", text: "Sorry, she is sick today. Can we move the lesson?", at: -240 }], next: ["Noted, thanks"] },
  { id: 3, name: "Mdm Siti", child: "", lesson: "", owner: YOU, msgs: [note("Asked to talk to a person", -600), { by: "parent", text: "Do you teach Secondary 3 Science?", at: -590 }, { by: "staff", text: "Yes, on Tuesdays and Fridays. Would you like a trial?", at: -360 }], next: ["Ok, but how much is the trial?", "Ok great"] },
  { id: 4, name: "Mr Tan", child: "Chloe", lesson: "Sat 2 pm, Primary English, Mrs Wong", owner: YOU, msgs: [note("The bot didn't understand their message", -310), { by: "parent", text: "Where do I park?", at: -300 }, { by: "staff", text: "There's a car park right behind the block.", at: -120 }, { by: "parent", text: "Ok thanks!", at: -60 }], next: ["Got it"] },
  { id: 5, name: "Mrs Chua", child: "Ethan", lesson: "Mon 4 pm, Primary Maths, Ms Tan", owner: "Mei", closed: { at: -7200, by: "Mei" }, msgs: [note("Asked to talk to a person", -9000), { by: "parent", text: "Is there homework over the holidays?", at: -8990 }, { by: "staff", text: "Just the two worksheets from last week.", at: -7500 }, { by: "parent", text: "Noted, thank you", at: -7300 }], next: ["Ok thanks"] },
  { id: 6, name: "Mr Lee", child: "Sophie", lesson: "Wed 5 pm, Primary Science, Mr Lim", owner: YOU, closed: { at: -3 * DAY, by: YOU }, msgs: [note("Asked to talk to a person", -3 * DAY - 1500), { by: "parent", text: "Can Sophie bring her own calculator?", at: -3 * DAY - 1490 }, { by: "staff", text: "Yes, any model is fine.", at: -3 * DAY - 700 }, { by: "parent", text: "Great, thanks", at: -3 * DAY - 600 }], next: ["Ok thanks"] },
  { id: 7, name: "Mdm Rosnah", child: "Hakim", lesson: "Thu 4 pm, Primary English, Mrs Wong", owner: "Mei", closed: { at: -20 * DAY, by: "" }, msgs: [note("The bot didn't understand their message", -20 * DAY - 2500), { by: "parent", text: "Is the centre open on the public holiday?", at: -20 * DAY - 2490 }, { by: "staff", text: "We're closed that day. Lessons are back on Tuesday.", at: -20 * DAY - 1900 }, { by: "parent", text: "Noted", at: -20 * DAY - 600 }], next: ["Ok thanks"] },
];
const NEW = [["Mrs Goh", "Jia En", "Is there a class on Christmas Eve?"], ["Mr Ong", "Lucas", "Can I speak to someone about the fees?"], ["Mdm Farah", "Aisyah", "My daughter left her water bottle in class."]];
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
type Sample = { now: number; chats: Chat[]; drafts: Record<number, string>; undoId: number | null; keepDays: number }; // drafts are kept per chat; undoId is the last chat closed
const FIRST: Sample = { now: 0, chats: START, drafts: {}, undoId: null, keepDays: 30 }, KEY = "kopi-sample-chats-2";
let state = FIRST, began = 0, ticking = 0;
const watchers = new Set<() => void>();
const seconds = () => Math.floor((Date.now() - began) / 1000);

function set(patch: Partial<Sample>) {
  state = { ...state, ...patch, now: seconds() };
  if (Object.keys(patch).length) try { sessionStorage.setItem(KEY, JSON.stringify({ began, state })); } catch { /* private window: it just isn't kept */ }
  watchers.forEach((f) => f());
}
export const expired = (chats: Chat[], now: number, days: number) => chats.filter((c) => c.closed && now - c.closed.at >= days * DAY);
// one tick a second: waiting times, the countdown, the bot taking over when it runs out, and old closed chats being cleared
function tick() {
  const now = seconds(), due = (c: Chat) => stateOf(c) === "done" && now - lastOf(c).at >= HANDOVER;
  const old = expired(state.chats, now, state.keepDays);
  set(state.chats.some(due) || old.length ? { chats: state.chats.filter((c) => !old.includes(c)).map((c) => (due(c) ? { ...c, closed: { at: now, by: "" } } : c)) } : {});
}
function subscribe(f: () => void) {
  if (!began) {
    began = Date.now();
    try { const kept = JSON.parse(sessionStorage.getItem(KEY) ?? "null"); if (kept) { began = kept.began; state = { ...kept.state, now: seconds() }; } } catch { /* start fresh */ }
  }
  watchers.add(f);
  if (!ticking) ticking = window.setInterval(tick, 1000);
  return () => { watchers.delete(f); if (!watchers.size) { window.clearInterval(ticking); ticking = 0; } };
}
export const useSample = () => useSyncExternalStore(subscribe, () => state, () => FIRST);

const change = (id: number, f: (c: Chat) => Chat, more: Partial<Sample> = {}) => set({ chats: state.chats.map((c) => (c.id === id ? f(c) : c)), ...more });
const without = (id: number) => ({ ...state.drafts, [id]: "" });
export const act = {
  type: (id: number, text: string) => set({ drafts: { ...state.drafts, [id]: text } }),
  takeOver: (id: number) => change(id, (c) => ({ ...c, owner: YOU, msgs: [...c.msgs, note(`You took over from ${c.owner}`, seconds())] })),
  keepOpen: (id: number) => change(id, (c) => ({ ...c, keep: true })),
  close: (id: number) => change(id, (c) => ({ ...c, closed: { at: seconds(), by: YOU } }), { undoId: id, drafts: without(id) }),
  // kept open, so the countdown doesn't close it again
  undo: (id: number) => change(id, (c) => ({ ...c, closed: undefined, keep: true }), { undoId: null }),
  dismiss: () => set({ undoId: null }),
  reopen: (id: number) => change(id, (c) => ({ ...c, closed: undefined, keep: true, owner: YOU, msgs: [...c.msgs, note("You reopened this chat", seconds())] }), state.undoId === id ? { undoId: null } : {}),
  send: (id: number, text: string) => {
    change(id, (c) => ({ ...c, owner: YOU, keep: false, msgs: [...c.msgs, { by: "staff", text, at: seconds() }] }), { drafts: without(id) });
    // the pretend parent answers after a moment
    window.setTimeout(() => change(id, (c) => (c.next.length && !c.closed && lastOf(c).by === "staff"
      ? { ...c, keep: false, msgs: [...c.msgs, { by: "parent", text: c.next[0], at: seconds() }], next: c.next.slice(1) } : c)), 3500);
  },
  another: () => {
    const id = Math.max(...state.chats.map((c) => c.id)) + 1, [name, child, words] = NEW.find(([n]) => !state.chats.some((c) => c.name === n)) ?? NEW[0];
    set({ chats: [...state.chats, { id, name, child, lesson: "Fri 3 pm, Primary Science, Mr Lim", owner: "", msgs: [note("Asked to talk to a person", seconds()), { by: "parent", text: words, at: seconds() }], next: ["Ok, thanks!"] }] });
  },
  // a shorter time clears the older chats right away
  keepFor: (keepDays: number) => { const old = expired(state.chats, seconds(), keepDays); set({ keepDays, chats: state.chats.filter((c) => !old.includes(c)) }); },
  restart: () => { began = Date.now(); set(FIRST); },
};

export const inState = (chats: Chat[], s: ChatState) => chats.filter((c) => stateOf(c) === s).sort((a, b) => lastOf(a).at - lastOf(b).at); // longest wait first
export const latestClosed = (chats: Chat[]) => inState(chats, "closed").sort((a, b) => b.closed!.at - a.closed!.at);
export const initial = (c: Chat) => c.name.split(" ").at(-1)![0];
