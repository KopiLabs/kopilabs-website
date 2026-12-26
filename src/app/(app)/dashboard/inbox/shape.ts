// The Inbox's chats, as both the server (load.ts) and the page (chats.ts, Inbox.tsx) see them. No "use client" here: the server
// reads these values too, and a value exported from a client file is only a reference on the server.

// every time here is in seconds since 1970; id is the customer's contact id
// msgs starts with a note (why they need the team). Someone can be handed to the team before any message of theirs is saved,
// and messages are saved only once the privacy notice says so; then the note is all there is, and it stands in as the last message.
// A reopened chat keeps its earlier messages, then a "Reopened" note.
export type Msg = { by: "parent" | "staff" | "note"; text: string; at: number };
// ends: when the bot takes over (staff_threads.handover_at), set by "Finished" or, with bye, by the parent's goodbye after a staff
// reply. The database decides both (its inbox_is_bye rule), so the page and the bot always agree; the page only counts down.
// phone: the customer's number, if they gave one.
// noLessons: the lessons didn't load, which isn't the same as none booked.
// whatsapp: the customer is on WhatsApp, which the Inbox can't reach yet: staff reply from the Telegram alert, if they get one.
export type Chat = {
  id: string; name: string; child: string; lesson: string; owner: string; keep?: boolean; ends?: number; bye?: boolean;
  closed?: { at: number; by: string }; whatsapp?: boolean; noLessons?: boolean; phone?: string; msgs: Msg[];
};

export const YOU = "You", HANDOVER = 600, DAY = 86400; // HANDOVER: seconds from "Finished" until the bot takes over
export const REPLY_MAX = 2000; // staff_send_reply's limit
// The bot saves a customer's messages for the Inbox only once its privacy notice says so (notice v7, the bot's
// NOTICES_THAT_KEEP_MESSAGES) and the business has settings.inbox_replies on. Until then they reach staff on Telegram, and
// each chat says so. Set this to true when notice v7 is live.
export const MESSAGES_SAVED = false;
export const messagesHere = (replies: unknown) => MESSAGES_SAVED && replies === true; // replies: settings.inbox_replies
export const KEEP = [[1, "24 hours"], [7, "7 days"], [30, "30 days"], [90, "3 months"], [365, "1 year"]] as const; // how long a closed chat shows in the Inbox, in days
export const keepDaysOf = (v: unknown) => (KEEP.some(([d]) => d === v) ? (v as number) : 30);

export type ChatState = "wait" | "replied" | "done" | "closed";
export const lastOf = (c: Chat) => c.msgs.filter((m) => m.by !== "note").at(-1) ?? c.msgs.at(-1)!;
export const stateOf = (c: Chat): ChatState => {
  if (c.closed) return "closed";
  if (c.ends) return "done"; // the bot takes over at `ends`, unless someone keeps it open or replies
  // a question still needs an answer, even in a chat kept open; a chat ending in a note (just handed over, or reopened) too
  return c.msgs.at(-1)!.by === "staff" ? "replied" : "wait";
};
