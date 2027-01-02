// What someone keeps on their own Today page: favourites (one-press shortcuts) and widgets, in their own order.
// It is saved with their login (Supabase user metadata), one small entry per business, so it follows them to any device and nobody else sees it.
// Never a permission: every page and every list still checks for itself what this person may see.
type Who = "all" | "desk" | "manager"; // desk: everyone but staff who only see their own bookings. manager: owner and admin

export const MAX_FAVS = 8;
export const SHORTCUTS: Record<string, { label: string; about: string; href: string; icon: string; who: Who }> = {
  book: { label: "New booking", about: "Book someone in", href: "/dashboard/calendar?new=1", who: "all", icon: "M8 2v4M16 2v4M3 9h18M21 12V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h7M18 15v6M15 18h6" },
  add: { label: "Add customer", about: "Save a new person", href: "/dashboard/customers/new", who: "desk", icon: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 5 2.7M19 8v6M16 11h6" },
  inbox: { label: "Inbox", about: "Chats with customers", href: "/dashboard/inbox", who: "desk", icon: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" },
  paid: { label: "Record payment", about: "Unpaid invoices, ready to mark", href: "/dashboard/invoices?tab=unpaid", who: "manager", icon: "M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM8.5 12l2.5 2.5 4.5-5" },
  invoice: { label: "New invoice", about: "Bill a customer", href: "/dashboard/invoices/new", who: "manager", icon: "M19 12V7l-4-4H6v18h6M14 3v5h5M9 12h4M18 15v6M15 18h6" },
  share: { label: "Share link", about: "Copy your booking link", href: "", who: "desk", icon: "M12 15V3M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" },
  calendar: { label: "Calendar", about: "The week at a glance", href: "/dashboard/calendar", who: "all", icon: "M8 2v4M16 2v4M3 9h18M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" },
  people: { label: "Customers", about: "Find someone", href: "/dashboard/customers", who: "all", icon: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4" },
  payments: { label: "Payments", about: "Money received", href: "/dashboard/payments", who: "manager", icon: "M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM2 10h20M6 15h4" },
  reports: { label: "Reports", about: "How the business is doing", href: "/dashboard/reports", who: "manager", icon: "M4 20h16M7 16v-5M12 16V5M17 16V9" },
  close: { label: "Close a day", about: "Holidays and days off", href: "/dashboard/calendar?closed=1", who: "manager", icon: "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" },
  hours: { label: "Working hours", about: "When people can book", href: "/dashboard/settings?s=hours", who: "manager", icon: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2" },
  services: { label: "Services", about: "What you offer, and prices", href: "/dashboard/settings?s=services", who: "manager", icon: "M3 12V4h8l10 10-8 8L3 12ZM7.5 8.5h.01" },
  team: { label: "Team", about: "Staff and what they can see", href: "/dashboard/team", who: "manager", icon: "M12 3 4 6v6c0 4.5 3.3 7.8 8 9 4.7-1.2 8-4.5 8-9V6l-8-3ZM9 12l2 2 4-4" },
};
const STANDARD_FAVS = ["book", "add", "inbox", "paid", "invoice", "share", "calendar", "people"];

// half: sits beside another half on a laptop. Everything is full width on a phone.
export const WIDGETS: Record<string, { title: string; about: string; half?: true; extra?: true; who: Who }> = {
  numbers: { title: "The numbers", about: "Bookings, turn-up and value for the period", who: "all" },
  replies: { title: "Waiting for your reply", about: "Customers who asked for a person", who: "desk" },
  next: { title: "Next up", about: "Who is coming next, one press to message them", half: true, extra: true, who: "all" },
  money: { title: "Money to collect", about: "What is unpaid, the most overdue first", half: true, extra: true, who: "manager" },
  todo: { title: "To do", about: "Attendance, follow-ups and clashes", half: true, who: "all" },
  lessons: { title: "Today's bookings", about: "Who is coming today", half: true, who: "all" },
  trials: { title: "Trials to follow up", about: "Came for a trial, booked nothing since", half: true, who: "desk" },
  enquiries: { title: "New enquiries", about: "New people in the last 24 hours", half: true, who: "desk" },
  trend: { title: "Bookings each week", about: "The last 8 weeks", half: true, who: "all" },
  capacity: { title: "Schedule capacity", about: "How full the next 7 days are", half: true, who: "all" },
  highlights: { title: "Highlights", about: "Things worth knowing, worked out from your numbers", who: "desk" },
  lanes: { title: "Today by staff member", about: "Everyone's day side by side", who: "desk" },
  quiet: { title: "Nothing booked next", about: "Recent customers to bring back", who: "desk" },
};

export type Cell = { id: string; half: boolean };
export type TodayLayout = { favs: string[]; cells: Cell[] };

export const layoutKey = (workspaceId: string) => `today_${workspaceId}`;
export const setupKey = (workspaceId: string) => `setup_${workspaceId}`; // "off" = the setup list was put away
const may = (who: Who, role: string) => who === "all" || (who === "desk" ? role !== "provider" : role === "owner" || role === "admin");
export const shortcutsFor = (role: string) => Object.keys(SHORTCUTS).filter((id) => may(SHORTCUTS[id].who, role));
export const widgetsFor = (role: string) => Object.keys(WIDGETS).filter((id) => may(WIDGETS[id].who, role));

export const standardToday = (role: string): TodayLayout => ({
  favs: STANDARD_FAVS.filter((id) => shortcutsFor(role).includes(id)).slice(0, 6),
  cells: widgetsFor(role).filter((id) => !WIDGETS[id].extra).map((id) => ({ id, half: !!WIDGETS[id].half })),
});

// Saved short, because it travels with every request: {f:["book"],w:["numbers","todo/2"]}, where /2 means half width.
export const packToday = (l: TodayLayout) => ({ f: l.favs, w: l.cells.map((c) => (c.half ? `${c.id}/2` : c.id)) });
// Whatever is saved or sent, keep only what exists and this role may have, once each. Nothing saved = the standard page.
export function readToday(raw: unknown, role: string): TodayLayout {
  const r = raw as { f?: unknown; w?: unknown } | null | undefined;
  if (!r || typeof r !== "object" || !Array.isArray(r.f) || !Array.isArray(r.w)) return standardToday(role);
  const words = (list: unknown[]) => list.filter((x): x is string => typeof x === "string").slice(0, 40);
  const shortcuts = shortcutsFor(role), widgets = widgetsFor(role);
  const cells = new Map(words(r.w).map((x) => { const [id, size] = x.split("/"); return [id, { id, half: size === "2" }] as const; }));
  return { favs: [...new Set(words(r.f))].filter((id) => shortcuts.includes(id)).slice(0, MAX_FAVS), cells: [...cells.values()].filter((c) => widgets.includes(c.id)) };
}
