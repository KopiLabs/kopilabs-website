// Server-only helpers for the dashboard. Queries run as the signed-in person, so row level security limits what comes back:
// owners and admins see the whole business, a tutor sees only their own lessons and none of the waiting chats.
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";

export type Workspace = {
  id: string;
  name: string;
  slug: string | null;
  timezone: string;
  template: string;
  type: "business" | "solo";
  plan: "starter" | "growth" | "pro";
  labels: Record<string, string>;
  branding?: unknown; // its logo; read it with logoUrl
  look?: unknown; // the theme the owner picked; read it with readLook
  replies?: unknown; // true: staff may reply from the Inbox (settings.inbox_replies, switched in Settings > Bot and FAQ)
};
// The database's plan names, as customers know them from the pricing page.
export const PLAN_NAMES: Record<Workspace["plan"], string> = { starter: "Kopi-O", growth: "Kopi", pro: "Kopi Gao" };
type Role = "owner" | "admin" | "front_desk" | "provider";
// prefs: what this person set up for themselves (their Today page, src/lib/today.ts). They can write anything there, so never trust it.
// many: this login belongs to more than one business, so the menu offers "Switch business"
export type Hub = { userId: string; email: string; many?: boolean; prefs: Record<string, unknown> } & ({ role: Role; workspace: Workspace } | { role: null; workspace: null });

// Which business someone with several has opened. Only a choice, never a permission: it counts only if they belong to that business.
export const BUSINESS_COOKIE = "kopi_business";
export const BUSINESS_COOKIE_SET = { path: "/", maxAge: 60 * 60 * 24 * 400, sameSite: "lax" } as const; // readable by SameBusiness.tsx

// Everyone's businesses, oldest first.
export const myBusinesses = cache(async () => {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase
    .from("members")
    .select("role, workspace:workspaces(id,name,slug,timezone,template,type,plan,labels,branding,look:settings->calendar_look,replies:settings->inbox_replies)")
    .eq("user_id", user.id)
    .order("created_at");
  const list = ((data ?? []) as unknown as { role: Role; workspace: Workspace | null }[]).filter((x): x is { role: Role; workspace: Workspace } => !!x.workspace);
  return { userId: user.id, email: user.email ?? "", prefs: user.user_metadata ?? {}, list };
});

export const getHub = cache(async (): Promise<Hub> => {
  const { userId, email, prefs, list } = await myBusinesses();
  if (!list.length) return { userId, email, prefs, role: null, workspace: null };
  if (list.length === 1) return { userId, email, prefs, ...list[0] };
  const chosen = (await cookies()).get(BUSINESS_COOKIE)?.value;
  const row = list.find((x) => x.workspace.id === chosen);
  if (!row) redirect("/dashboard/choose"); // several businesses and none picked yet: ask
  return { userId, email, prefs, many: true, ...row };
});

// One fixed word list for every kind of business, so the product reads the same everywhere and we never have to guess what a business
// calls things. A business's own labels (workspaces.labels) are left alone, because the bot reads them, but they no longer change this
// screen's wording. The only thing taken from them is whether people book on behalf of others (a guardian), which turns on the
// "who attends" rows for a parent and their children.
export type Vocab = {
  provider: string; providers: string; client: string; clients: string; session: string; sessions: string;
  contacts: string; guardian: string | null; newLabel: string;
};
export function vocab(w: Workspace): Vocab {
  const onBehalf = !!(w.labels ?? {}).guardian;
  return {
    provider: "Staff member", providers: "Staff",
    client: onBehalf ? "Attendee" : "Customer", clients: onBehalf ? "Attendees" : "Customers",
    session: "Booking", sessions: "Bookings",
    contacts: "Customers",
    guardian: onBehalf ? "Account holder" : null,
    newLabel: "New booking",
  };
}

/* ───── time zones: "today" means today in the business's own zone ───── */
function offsetMs(date: Date, tz: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(date);
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - date.getTime();
}
// Making a formatter is slow and the month view asks for thousands of dates, so keep one per timezone.
const ymdFormats = new Map<string, Intl.DateTimeFormat>();
export const ymdIn = (tz: string, d: Date) => { // 2026-12-16
  let f = ymdFormats.get(tz);
  if (!f) ymdFormats.set(tz, (f = new Intl.DateTimeFormat("en-CA", { timeZone: tz })));
  return f.format(d);
};
export const midnight = (ymd: string, tz: string) => {
  const guess = new Date(`${ymd}T00:00:00Z`);
  return new Date(guess.getTime() - offsetMs(guess, tz));
};
export const addDays = (ymd: string, n: number) => new Date(new Date(`${ymd}T00:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);
export function minutesIn(tz: string, d: Date) {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).formatToParts(d);
  return Number(p.find((x) => x.type === "hour")!.value) * 60 + Number(p.find((x) => x.type === "minute")!.value);
}
export function dayRange(tz: string, now = new Date()) {
  const ymd = ymdIn(tz, now);
  return { start: midnight(ymd, tz), end: midnight(addDays(ymd, 1), tz) };
}
// Monday to Sunday containing today.
export function weekDays(tz: string, now = new Date()) {
  const ymd = ymdIn(tz, now);
  const dow = (new Date(`${ymd}T00:00:00Z`).getUTCDay() + 6) % 7; // Mon = 0
  const mon = addDays(ymd, -dow);
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDays(mon, i);
    return { ymd: d, start: midnight(d, tz), end: midnight(addDays(d, 1), tz), today: d === ymd };
  });
}

/* ───── data ───── */
export type BookingRow = {
  id: string; student_name: string; start_at: string; end_at: string; created_at: string;
  status: "confirmed" | "cancelled" | "attended" | "no_show";
  service_id: string | null; provider_id: string | null; capacity: number | null; // this lesson's own number of places; null = the service's
  service: { name: string; duration_min: number; is_trial: boolean; capacity: number } | null;
  provider: { name: string } | null;
  parent: { id: string; name: string } | null;
};
const BOOKING_COLS =
  "id,student_name,start_at,end_at,created_at,status,service_id,provider_id,capacity,service:services(name,duration_min,is_trial,capacity),provider:providers(name),parent:contacts!bookings_parent_contact_id_fkey(id,name)";

export async function bookingsBetween(w: Workspace, from: Date, to: Date): Promise<BookingRow[]> {
  const supabase = await supabaseServer();
  const all: BookingRow[] = [];
  for (let at = 0; ; at += 1000) { // the database returns at most 1000 rows a call, and a busy month has more
    const { data, error } = await supabase.from("bookings").select(BOOKING_COLS).eq("workspace_id", w.id).neq("status", "cancelled")
      .gte("start_at", from.toISOString()).lt("start_at", to.toISOString()).order("start_at").order("id").range(at, at + 999);
    if (error) throw new Error("Bookings didn't load"); // never show a failed load as "nothing booked" (dashboard/error.tsx shows instead)
    all.push(...((data ?? []) as unknown as BookingRow[]));
    if ((data?.length ?? 0) < 1000) return all;
  }
}

// Bookings still to come that overlap any of these times (used for closed days). Asked in groups, so the web address never gets too long.
export async function upcomingIn(w: Workspace, spans: { from: Date; to: Date }[]): Promise<BookingRow[]> {
  if (!spans.length) return [];
  const supabase = await supabaseServer();
  const groups = Array.from({ length: Math.ceil(spans.length / 40) }, (_, i) => spans.slice(i * 40, i * 40 + 40));
  const found = await Promise.all(groups.map((g) => supabase.from("bookings").select(BOOKING_COLS).eq("workspace_id", w.id).eq("status", "confirmed")
    .gt("start_at", new Date().toISOString()).or(g.map((s) => `and(start_at.lt.${s.to.toISOString()},end_at.gt.${s.from.toISOString()})`).join(",")).order("start_at")));
  if (found.some((r) => r.error)) throw new Error("Bookings didn't load");
  return found.flatMap((r) => r.data ?? []) as unknown as BookingRow[];
}

export type ClosedDay = { id: string; day: string; reason: string | null; start_time?: string | null; end_time?: string | null };
// When the whole business is shut, all day or for some hours, from today on (or from an earlier day).
export async function closedDaysOf(w: Workspace, from = ymdIn(w.timezone, new Date())): Promise<ClosedDay[]> {
  const supabase = await supabaseServer();
  const { data } = await supabase.from("closed_days").select("*").eq("workspace_id", w.id).gte("day", from).order("day").limit(200);
  return (data ?? []) as ClosedDay[];
}
// Lessons still booked while the business is closed, per closure. "Kept" ones were already seen on this device and are fine.
export async function closedClashes(w: Workspace, closed: ClosedDay[]) {
  const asMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const spanOf = (c: ClosedDay) => {
    const at = (m: number) => new Date(midnight(c.day, w.timezone).getTime() + m * 60000);
    return c.start_time && c.end_time ? { from: at(asMin(c.start_time)), to: at(asMin(c.end_time)) } : { from: at(0), to: midnight(addDays(c.day, 1), w.timezone) };
  };
  const inClosed = await upcomingIn(w, closed.map(spanOf));
  const keptKeys = new Set((await cookies()).get("kept_lessons")?.value.split("."));
  return closed.map((c) => {
    const s = spanOf(c), rows = inClosed.filter((b) => new Date(b.start_at) < s.to && new Date(b.end_at) > s.from);
    const keys = rows.map((b) => c.id.slice(0, 8) + b.id.slice(0, 8));
    return { c, keys, rows, kept: keys.every((k) => keptKeys.has(k)) };
  }).filter((x) => x.rows.length > 0);
}

export type FollowUp = { id: string; title: string; due_at: string; contact_id: string; contact: { name: string } | null };
// Follow-ups due by the end of today, oldest first. Staff see the ones given to them, or to nobody, for the customers they serve.
export async function followUpsDue(w: Workspace, before: Date, mineOnly?: string): Promise<FollowUp[]> {
  const supabase = await supabaseServer();
  let ask = supabase.from("follow_ups").select("id,title,due_at,contact_id,contact:contacts(name)").eq("workspace_id", w.id).is("done_at", null).lt("due_at", before.toISOString());
  if (mineOnly) ask = ask.or(`assigned_to.eq.${mineOnly},assigned_to.is.null`);
  const { data, error } = await ask.order("due_at").limit(200);
  if (error) throw new Error("Follow-ups didn't load");
  return (data ?? []) as unknown as FollowUp[];
}

export type Provider = { id: string; name: string; user_id: string | null };
export async function providersOf(w: Workspace): Promise<Provider[]> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("providers").select("id,name,user_id").eq("workspace_id", w.id).eq("active", true).order("name");
  if (error) throw new Error("Providers didn't load");
  return (data ?? []) as Provider[];
}

// Says if someone is off for a whole day: no weekly hours on that weekday (and no extra hours added), or a day off marked.
// Someone with no hours set at all isn't called "off", and if this doesn't load nobody is.
export async function daysOff(w: Workspace, first: string, last: string): Promise<(provider: string, ymd: string) => boolean | undefined> {
  const supabase = await supabaseServer();
  const [{ data: rules, error: e1 }, { data: changes, error: e2 }] = await Promise.all([
    supabase.from("availability_rules").select("provider_id,weekday").eq("workspace_id", w.id),
    supabase.from("availability_exceptions").select("provider_id,day,kind,start_time").eq("workspace_id", w.id).gte("day", first).lte("day", last),
  ]);
  if (e1 || e2) return () => false;
  return (provider, ymd) => {
    const that = changes.filter((x) => x.provider_id === provider && x.day === ymd);
    if (that.some((x) => x.kind === "extra")) return false;
    if (that.some((x) => x.kind === "off" && !x.start_time)) return true;
    const own = rules.filter((r) => r.provider_id === provider);
    if (!own.length) return undefined; // no hours set at all
    return !own.some((r) => r.weekday === new Date(`${ymd}T00:00:00Z`).getUTCDay());
  };
}

// When someone works on a day, as minutes from midnight ([[540, 780], [840, 1080]]), worked out the way the bot does it: weekly hours
// plus extra hours, minus time off. undefined = they have no hours set at all. null = this didn't load, so nothing should be shaded.
export type Span = [from: number, to: number];
export async function workingHours(w: Workspace, first: string, last: string): Promise<(provider: string, ymd: string) => Span[] | null | undefined> {
  const supabase = await supabaseServer();
  const [{ data: rules, error: e1 }, { data: changes, error: e2 }] = await Promise.all([
    supabase.from("availability_rules").select("provider_id,weekday,start_time,end_time").eq("workspace_id", w.id),
    supabase.from("availability_exceptions").select("provider_id,day,kind,start_time,end_time").eq("workspace_id", w.id).gte("day", first).lte("day", last),
  ]);
  if (e1 || e2) return () => null;
  const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  return (provider, ymd) => {
    const own = rules.filter((r) => r.provider_id === provider), that = changes.filter((x) => x.provider_id === provider && x.day === ymd);
    if (!own.length && !that.some((x) => x.kind === "extra")) return undefined;
    const weekday = new Date(`${ymd}T00:00:00Z`).getUTCDay();
    const open = joinSpans([...own.filter((r) => r.weekday === weekday), ...that.filter((x) => x.kind === "extra")].map((x): Span => [min(x.start_time), min(x.end_time)]));
    return that.filter((x) => x.kind === "off").reduce<Span[]>((left, x) => {
      const a = x.start_time ? min(x.start_time) : 0, b = x.end_time ? min(x.end_time) : 1440;
      return left.flatMap(([s, e]): Span[] => [[s, Math.min(e, a)] as Span, [Math.max(s, b), e] as Span].filter(([f, t]) => t > f));
    }, open);
  };
}
// Puts overlapping or touching spans together, earliest first.
export const joinSpans = (list: Span[]) => [...list].sort((a, b) => a[0] - b[0]).reduce<Span[]>((out, [s, e]) => {
  const end = out.at(-1);
  if (end && s <= end[1]) end[1] = Math.max(end[1], e); else out.push([s, e]);
  return out;
}, []);

// How to reach a few customers, for the lesson panel. Row level security limits who can be looked up.
export async function reachOf(w: Workspace, ids: string[]): Promise<Map<string, { phone: string; email: string }>> {
  if (!ids.length) return new Map();
  const { data } = await (await supabaseServer()).from("contacts").select("id,phone,email").eq("workspace_id", w.id).in("id", ids);
  return new Map((data ?? []).map((c) => [c.id as string, { phone: (c.phone as string) ?? "", email: (c.email as string) ?? "" }]));
}

// How much of the bookable time is taken: for a person (or everyone) on a day, minutes open and minutes booked inside them.
// Open time is worked out the way the bot does it: weekly hours plus extra hours, minus time off (closed days are time off too).
export async function fullness(w: Workspace, first: string, last: string, rows: BookingRow[], only?: string): Promise<(ymd: string) => { open: number; booked: number; free: number }> {
  const supabase = await supabaseServer();
  const [{ data: staff, error: e0 }, { data: rules, error: e1 }, { data: changes, error: e2 }] = await Promise.all([
    supabase.from("providers").select("id").eq("workspace_id", w.id).eq("active", true),
    supabase.from("availability_rules").select("provider_id,weekday,start_time,end_time").eq("workspace_id", w.id),
    supabase.from("availability_exceptions").select("provider_id,day,kind,start_time,end_time").eq("workspace_id", w.id).gte("day", first).lte("day", last),
  ]);
  if (e0 || e1 || e2) throw new Error("Working hours didn't load");
  const STEP = 5, CELLS = 1440 / STEP; // the day in 5-minute squares
  const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const people = staff.filter((p) => !only || p.id === only);
  return (ymd) => {
    const start = midnight(ymd, w.timezone).getTime(), weekday = new Date(`${ymd}T00:00:00Z`).getUTCDay();
    const gone = (Date.now() - start) / 60000 / STEP; // squares already past can't be booked any more
    let open = 0, booked = 0, free = 0;
    for (const p of people) {
      const cells = new Uint8Array(CELLS); // 0 shut, 1 free, 2 booked
      const paint = (from: number, to: number, value: number, openOnly = false) => {
        for (let i = Math.max(0, Math.floor(from / STEP)); i < Math.min(CELLS, Math.ceil(to / STEP)); i++) if (!openOnly || cells[i]) cells[i] = value;
      };
      for (const r of rules) if (r.provider_id === p.id && r.weekday === weekday) paint(min(r.start_time), min(r.end_time), 1);
      const that = changes.filter((x) => x.provider_id === p.id && x.day === ymd);
      for (const x of that) if (x.kind === "extra") paint(min(x.start_time), min(x.end_time), 1);
      for (const x of that) if (x.kind === "off") paint(x.start_time ? min(x.start_time) : 0, x.end_time ? min(x.end_time) : 1440, 0);
      for (const b of rows) if (b.provider_id === p.id) paint((new Date(b.start_at).getTime() - start) / 60000, (new Date(b.end_at).getTime() - start) / 60000, 2, true);
      cells.forEach((c, i) => { if (c) open += STEP; if (c === 2) booked += STEP; if (c === 1 && i >= gone) free += STEP; });
    }
    return { open, booked, free };
  };
}

// The bookings that follow these on the same weekday and time, for the same person, service and staff member: what "repeat every week" made.
// The database doesn't link them to each other, so they are found by looking alike. Nothing found also when it didn't load.
export async function weeklyAfter(w: Workspace, ids: string[]): Promise<Map<string, { id: string; start: string }[]>> {
  const out = new Map<string, { id: string; start: string }[]>();
  if (!ids.length) return out;
  type Row = { id: string; start_at: string; service_id: string | null; provider_id: string | null; student_contact_id: string | null; parent_contact_id: string | null; student_name: string };
  const supabase = await supabaseServer(), cols = "id,start_at,service_id,provider_id,student_contact_id,parent_contact_id,student_name";
  const { data } = await supabase.from("bookings").select(cols).eq("workspace_id", w.id).eq("status", "confirmed").in("id", ids);
  const own = (data ?? []) as Row[], first = own[0];
  if (!first?.service_id || !first.provider_id) return out;
  const { data: next } = await supabase.from("bookings").select(cols).eq("workspace_id", w.id).eq("status", "confirmed").eq("service_id", first.service_id).eq("provider_id", first.provider_id)
    .gt("start_at", first.start_at).order("start_at").limit(1000);
  const weekday = (iso: string) => new Date(`${ymdIn(w.timezone, new Date(iso))}T00:00:00Z`).getUTCDay(), minute = (iso: string) => minutesIn(w.timezone, new Date(iso));
  const same = (a: Row, b: Row) => (a.student_contact_id ? a.student_contact_id === b.student_contact_id : !!a.parent_contact_id && a.parent_contact_id === b.parent_contact_id && a.student_name === b.student_name);
  for (const b of own) {
    const list = ((next ?? []) as Row[]).filter((x) => x.start_at > b.start_at && same(b, x) && weekday(x.start_at) === weekday(b.start_at) && minute(x.start_at) === minute(b.start_at));
    if (list.length) out.set(b.id, list.map((x) => ({ id: x.id, start: x.start_at })));
  }
  return out;
}

// The five things a new business sets up first, in order, for the Today page (Settings shows the same steps).
export async function setupSteps(w: Workspace): Promise<{ id: string; label: string; done: boolean }[]> {
  const supabase = await supabaseServer();
  const [services, staff, links, rules, bots] = await Promise.all([
    supabase.from("services").select("id,price_cents").eq("workspace_id", w.id).eq("active", true),
    supabase.from("providers").select("id").eq("workspace_id", w.id).eq("active", true),
    supabase.from("provider_services").select("provider_id,service_id"),
    supabase.from("availability_rules").select("provider_id").eq("workspace_id", w.id),
    supabase.from("channels").select("id").eq("workspace_id", w.id).eq("type", "telegram").eq("status", "active"),
  ]);
  const people = staff.data ?? [], offered = new Set((services.data ?? []).map((x) => x.id));
  const every = (has: (id: string) => boolean) => people.length > 0 && people.every((p) => has(p.id));
  return [
    { id: "business", label: "Add your business name", done: w.name.trim().length > 1 },
    { id: "services", label: "Set up your services and prices", done: (services.data ?? []).some((x) => Number(x.price_cents) > 0) },
    { id: "team", label: "Assign services to your team", done: every((id) => (links.data ?? []).some((l) => l.provider_id === id && offered.has(l.service_id))) },
    { id: "hours", label: "Set your team's working hours", done: every((id) => (rules.data ?? []).some((r) => r.provider_id === id)) },
    { id: "bot", label: "Connect your Telegram bot", done: (bots.data ?? []).length > 0 },
  ];
}

export type Waiting = { contactId: string | null; name: string; phone: string | null; text: string; quote: boolean; waitMin: number };
// The bot saves why it passed someone on as a short code. Anything else is shown as it is. Also the Inbox's first line.
export const ASKED: Record<string, string> = {
  button: "Asked to talk to a person", late_change: "Wants to change a booking after the cut-off",
  data_request: "Asked about their personal data", unmatched: "The bot didn't understand their message",
  regular_lessons: "Asked about regular lessons (trial already used)",
};
// People who asked for a person and haven't had a reply yet, longest wait first. Owners, admins and front desk can read these (row
// level security), so staff get an empty list. A reply counts when it is logged in `messages`, or when staff hand the chat back to the bot.
// replied: chats still open where the last word we know of is ours.
export async function waitingFor(w: Workspace): Promise<{ waiting: Waiting[]; replied: number }> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("staff_threads").select("reason,handed_off_at,contact:contacts(id,name,phone)")
    .eq("workspace_id", w.id).eq("status", "staff").is("handover_at", null).order("handed_off_at"); // a chat counting down to the bot is finished, as in the Inbox
  if (error) throw new Error("Waiting chats didn't load"); // never show a failed load as "no one is waiting"
  const threads = data as unknown as { reason: string; handed_off_at: string; contact: { id: string; name: string; phone: string | null } | null }[];
  const ids = threads.flatMap((t) => (t.contact ? [t.contact.id] : []));
  if (!ids.length && !threads.length) return { waiting: [], replied: 0 };
  const { data: said } = await supabase.from("messages").select("contact_id,direction,body,created_at").eq("workspace_id", w.id).in("contact_id", ids)
    .gte("created_at", threads[0].handed_off_at).order("created_at", { ascending: false }).limit(500);
  const now = Date.now();
  const waiting = threads.flatMap((t) => {
    const chat = (said ?? []).filter((x) => x.contact_id === t.contact?.id && x.created_at >= t.handed_off_at); // newest first
    if (chat[0]?.direction === "out") return []; // the last word was ours
    // waiting since their first message after our last reply, or since they asked
    const reply = chat.findIndex((x) => x.direction === "out");
    const unanswered = reply < 0 ? chat : chat.slice(0, reply);
    const since = reply < 0 ? t.handed_off_at : unanswered[unanswered.length - 1].created_at;
    return [{
      contactId: t.contact?.id ?? null, name: t.contact?.name ?? "Someone", phone: t.contact?.phone ?? null,
      text: chat[0]?.body ?? ASKED[t.reason] ?? (t.reason || ASKED.button), quote: !!chat[0],
      waitMin: Math.max(0, Math.round((now - new Date(since).getTime()) / 60000)),
    }];
  }).sort((a, b) => b.waitMin - a.waitMin);
  return { waiting, replied: threads.length - waiting.length };
}

// wa.me wants a country code; a bare 8-digit number is a Singapore one.
export const waNumber = (phone: string) => {
  const d = phone.replace(/\D/g, "");
  return d.length === 8 ? "65" + d : d;
};

export type Enquiry = { contactId: string | null; name: string; text: string; kind: "Trial" | "New"; at: string };
// New in the last 24 hours: trial bookings, and new leads.
export async function newEnquiries(w: Workspace, on?: { start: Date; end: Date }): Promise<Enquiry[]> {
  const supabase = await supabaseServer();
  const since = (on?.start ?? new Date(Date.now() - 86400000)).toISOString(), until = (on?.end ?? new Date()).toISOString();
  const stages = on ? ["new", "contacted", "trial_booked", "enrolled", "lost"] : ["new"];
  const [leads, trials] = await Promise.all([
    supabase.from("leads").select("contact_id,parent_name,student_name,notes,preferred_time,created_at").eq("workspace_id", w.id).in("stage", stages).gte("created_at", since).lt("created_at", until),
    supabase.from("bookings").select(BOOKING_COLS).eq("workspace_id", w.id).neq("status", "cancelled").gte("created_at", since).lt("created_at", until),
  ]);
  const out: Enquiry[] = [];
  for (const b of ((trials.data ?? []) as unknown as BookingRow[]).filter((x) => x.service?.is_trial))
    out.push({ contactId: b.parent?.id ?? null, name: b.parent?.name ?? b.student_name, text: `Booked ${/^[aeiou]/i.test(b.service!.name) ? "an" : "a"} ${b.service!.name.toLowerCase()}`, kind: "Trial", at: b.created_at });
  for (const l of (leads.data ?? []) as { contact_id: string | null; parent_name: string; student_name: string; notes: string; preferred_time: string; created_at: string }[])
    out.push({ contactId: l.contact_id, name: l.parent_name || l.student_name || "New enquiry", text: l.notes || l.preferred_time || "Asked about a place", kind: "New", at: l.created_at });
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

// Free times a booking can move to: the same list the bot and booking page offer (backend decides, so hours, leave and clashes are respected).
export async function freeTimes(serviceId: string, providerId: string, days = 21): Promise<string[]> {
  const supabase = await supabaseServer();
  const from = new Date(), to = new Date(Date.now() + days * 86400000);
  const { data, error } = await supabase.rpc("bookable_times", { p_service: serviceId, p_from: from.toISOString().slice(0, 10), p_to: to.toISOString().slice(0, 10), p_provider: providerId });
  if (error) throw new Error("Free times didn't load");
  return ((data ?? []) as { start_at: string }[]).map((r) => r.start_at);
}

// Where a whole lesson could start between two days, if it had this service, person, length and number of places. The database answers, with
// room for everyone in it, and its own bookings don't block it. `ids` is everyone in the lesson.
export async function lessonTimes(ids: string[], l: { service: string; provider: string; minutes: number; places: number }, first: string, last: string): Promise<string[]> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("lesson_times", { p_bookings: ids, p_service: l.service, p_provider: l.provider, p_from: first, p_to: last, p_minutes: l.minutes, p_capacity: l.places });
  if (error) throw new Error("Free times didn't load");
  return ((data ?? []) as { start_at: string }[]).map((r) => r.start_at);
}

// Who does what: each active service id with the ids of the people who do it.
export async function teachersOf(serviceIds: string[]): Promise<Map<string, string[]>> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("provider_services").select("provider_id,service_id").in("service_id", serviceIds);
  if (error) throw new Error("Who does each service didn't load");
  const by = new Map<string, string[]>();
  for (const l of data ?? []) by.set(l.service_id, [...(by.get(l.service_id) ?? []), l.provider_id]);
  return by;
}

export type Service = { id: string; name: string; duration_min: number; is_trial: boolean; capacity: number };
export async function servicesOf(w: Workspace): Promise<Service[]> {
  const supabase = await supabaseServer();
  const { data } = await supabase.from("services").select("id,name,duration_min,is_trial,capacity").eq("workspace_id", w.id).eq("active", true).order("name");
  return (data ?? []) as Service[];
}

export type Contact = {
  id: string; kind: "parent" | "student"; name: string; phone: string | null; email: string | null; parent_id: string | null;
  level: string | null; school: string | null; status: "active" | "paused" | "left"; tags: string[] | null; chat_id: string | null; created_at: string;
};
export type ContactBooking = {
  id: string; parent_contact_id: string | null; student_contact_id: string | null; student_name: string; start_at: string;
  status: "confirmed" | "cancelled" | "attended" | "no_show" | "late_cancelled"; service: { name: string; is_trial: boolean } | null; provider: { name: string } | null;
};
// Everyone this person may see (owners/admins: all; a provider: only the clients on their own bookings; row level security decides).
export async function contactsAndBookings(w: Workspace) {
  const supabase = await supabaseServer();
  const people = async () => {
    const all: Contact[] = [];
    for (let from = 0; ; from += 1000) { // the database returns at most 1000 rows a call
      const { data, error } = await supabase.from("contacts").select("id,kind,name,phone,email,parent_id,level,school,status,tags,chat_id,created_at")
        .eq("workspace_id", w.id).order("name").order("id").range(from, from + 999);
      if (error) throw new Error("Customers didn't load");
      all.push(...((data ?? []) as Contact[]));
      if ((data?.length ?? 0) < 1000) return all;
    }
  };
  const history = async () => {
    const all: ContactBooking[] = [];
    for (let from = 0; from < 20000; from += 1000) {
      const { data, error } = await supabase.from("bookings").select("id,parent_contact_id,student_contact_id,student_name,start_at,status,service:services(name,is_trial),provider:providers(name)")
        .eq("workspace_id", w.id).order("start_at", { ascending: false }).order("id").range(from, from + 999);
      if (error) throw new Error("Bookings didn't load");
      all.push(...((data ?? []) as unknown as ContactBooking[]));
      if ((data?.length ?? 0) < 1000) break;
    }
    return all;
  };
  const [contacts, bookings] = await Promise.all([people(), history()]);
  return { contacts, bookings };
}

// The business's team, for choosing an account owner and for showing who wrote a note. Any member may read it.
export type TeamMember = { user_id: string; email: string; role: Role };
export async function teamOf(w: Workspace): Promise<TeamMember[]> {
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("team_names", { p_workspace: w.id });
  return (data ?? []) as TeamMember[];
}
export const ROLE_NAMES: Record<Role, string> = { owner: "Owner", admin: "Admin", front_desk: "Front desk", provider: "Staff" };
