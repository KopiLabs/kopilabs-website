import { pageAll } from "@/lib/page-all";
import { messagesHere } from "./inbox/shape";
import type { ReactNode } from "react";
import {
  addDays, bookingsBetween, closedClashes, closedDaysOf, contactsAndBookings, dayRange, followUpsDue, fullness, getHub, midnight, minutesIn, newEnquiries, providersOf, setupSteps, vocab,
  waitingFor, waNumber, weekDays, ymdIn, type BookingRow, type ContactBooking, type Enquiry, type Waiting,
} from "@/lib/hub";
import { groupLessons, hourLabel, tintFor, type Lesson } from "@/lib/calendar";
import { readLook } from "@/lib/calendar-look";
import { clock } from "@/lib/clock";
import { supabaseServer } from "@/lib/supabase";
import { createBusiness } from "../actions";
import { markBooking } from "./booking-actions";
import { setFollowUpDone } from "./contact-actions";
import { INDUSTRIES } from "@/lib/industries";
import { Logo } from "../Logo";
import { Board, Customise } from "./Board";
import { DayPick } from "./DayPick";
import { Flash } from "./Flash";
import { Trend } from "./reports/charts";
import { Rolling } from "./Rolling";
import { Shell } from "./Shell";
import { BusyLink, Submit } from "../Busy";
import { hideSetup } from "./today-actions";
import { headers } from "next/headers";
import { nextInstalment, planWithState } from "@/lib/invoice-data";
import { money } from "@/lib/money";
import { linkBase } from "@/lib/public-doc";
import { SHORTCUTS, WIDGETS, layoutKey, readToday, setupKey, shortcutsFor, standardToday, widgetsFor } from "@/lib/today";

export const dynamic = "force-dynamic";

const SETUP_ERRORS: Record<string, string> = {
  name: "Give your business a name (2 to 80 characters).",
  failed: "We couldn't set that up. Try again, or use a different name.",
};

function SetupForm({ error }: { error?: string }) {
  return (
    <main className="auth">
      <form className="auth-card" action={createBusiness}>
        <Logo />
        <h1>Set up your business</h1>
        <p className="sub">This takes a minute. You can change everything later.</p>
        {error && SETUP_ERRORS[error] && <div className="alert" role="alert">{SETUP_ERRORS[error]}</div>}
        <div className="field">
          <label htmlFor="name">Business name</label>
          <input className="input" id="name" name="name" maxLength={80} required />
        </div>
        <div className="field">
          <label htmlFor="type">Who is it for?</label>
          <select className="input" id="type" name="type" defaultValue="business">
            <option value="business">A business with a team</option>
            <option value="solo">Just me</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="template">What kind of business?</label>
          <select className="input" id="template" name="template" defaultValue="" required>
            <option value="" disabled>Choose one…</option>
            {INDUSTRIES.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
          </select>
          <span className="note">This sets the words you see, like Client or Patient. You can change them later.</span>
        </div>
        <Submit className="btn primary block">Create</Submit>
      </form>
    </main>
  );
}

/* ───── small helpers ───── */
const pl = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const ago = (min: number) => (min < 60 ? `${min} min` : min < 1440 ? pl(Math.floor(min / 60), "hour", "hours") : pl(Math.floor(min / 1440), "day", "days"));
const PERIODS = [[1, "Today"], [7, "7 days"], [30, "30 days"]] as const;
const SHOWN = 4; // of each kind of to-do, so one long list never hides the others
const ROWS = 7; // lessons listed on a busy day

const FLASH: Record<string, [string, boolean]> = {
  marked: ["Marked. To change it, open it in the calendar.", true], fu_done: ["Follow-up done.", true],
  denied: ["You aren't allowed to do that.", false], failed: ["Something went wrong. Try again.", false], early: ["You can mark this once it has started.", false],
};

type Bill = { id: string; customer_name: string; due_on: string | null; total_cents: number; paid_cents: number; invoice_instalments: { seq: number; due_on: string; amount_cents: number }[] };

function Need({ dot, title, sub, late, children }: { dot: "red" | "amber"; title: string; sub: string; late?: boolean; children: ReactNode }) {
  return (
    <li className="need">
      <span className="dot" style={{ background: `var(--${dot})` }} aria-hidden />
      <div><b>{title}</b><p className={late ? "late" : undefined}>{sub}</p></div>
      <span className="acts">{children}</span>
    </li>
  );
}

// Today: the numbers first, then charts, what needs doing, the day's lessons and the rest. Owners, admins and front desk see the business; staff see their own.
export default async function Today({ searchParams }: { searchParams: Promise<{ e?: string; m?: string; p?: string; d?: string; mark?: string }> }) {
  const { e, m, p: picked, d: asked, mark } = await searchParams;
  const hub = await getHub();
  if (!hub.workspace) return <SetupForm error={e} />;

  const w = hub.workspace, tz = w.timezone;
  const v = vocab(w);
  const solo = w.type === "solo";
  const tutor = hub.role === "provider";
  const lead = !tutor; // owners, admins, front desk and solo owners look after everyone; a tutor only sees their own lessons
  const manager = hub.role === "owner" || hub.role === "admin"; // front desk doesn't see money
  const session = v.session.toLowerCase(), sessions = v.sessions.toLowerCase();

  const look = readLook(w.look);
  const now = new Date();
  const todayYmd = ymdIn(tz, now), tomorrowYmd = addDays(todayYmd, 1);
  // ?d=2026-12-17 shows that one date only; anything that isn't a real date is ignored, and today is the normal page
  const real = /^20\d{2}-\d{2}-\d{2}$/.test(asked ?? "") && !isNaN(Date.parse(`${asked}T00:00:00Z`)) && addDays(asked!, 0) === asked;
  const pick = real && asked !== todayYmd ? asked! : null;
  const day = pick ? { start: midnight(pick, tz), end: midnight(addDays(pick, 1), tz) } : dayRange(tz, now);
  const future = day.start > now;
  const week = weekDays(tz, now);
  // a week back for attendance not marked yet, to a week ahead for how full the days are
  const tomorrowEnd = midnight(addDays(todayYmd, 2), tz);
  const db = await supabaseServer();
  let billsFailed = false; // so a failed read never looks like nothing is owed
  const [providers, allRows, closed, due, chats, enquiries, { contacts, bookings }, priced, unpaid] = await Promise.all([
    providersOf(w),
    pick ? bookingsBetween(w, day.start, day.end) : bookingsBetween(w, midnight(addDays(todayYmd, -7), tz), midnight(addDays(todayYmd, 8), tz)),
    closedDaysOf(w, pick && pick < todayYmd ? pick : undefined),
    followUpsDue(w, day.end, tutor ? hub.userId : undefined),
    lead ? waitingFor(w) : Promise.resolve({ waiting: [] as Waiting[], replied: 0 }),
    lead ? newEnquiries(w, pick ? day : undefined) : Promise.resolve([] as Enquiry[]),
    contactsAndBookings(w), // a tutor only gets their own (row level security)
    manager ? db.from("services").select("name,price_cents").eq("workspace_id", w.id) : Promise.resolve({ data: [] }),
    manager && !pick ? pageAll<Bill>((a, b) => db.from("invoices").select("id,customer_name,due_on,total_cents,paid_cents,invoice_instalments(seq,due_on,amount_cents)").eq("workspace_id", w.id).eq("status", "unpaid").order("seq").range(a, b).then((r) => { if (r.error) billsFailed = true; return r; })) : Promise.resolve({ data: [] as Bill[] }),
  ]);
  const clashes = lead ? (await closedClashes(w, closed)).filter((x) => !x.kept && (!pick || x.c.day === pick)) : [];
  const followUps = pick ? due.filter((x) => new Date(x.due_at) >= day.start) : due; // one date: only what was due that day

  const rows = allRows.filter((b) => (b.status as string) !== "late_cancelled");
  const within = (from: Date, until: Date) => groupLessons(rows.filter((b: BookingRow) => new Date(b.start_at) >= from && new Date(b.start_at) < until), providers);
  const lessons = within(day.start, day.end);
  const tomorrow = within(day.end, tomorrowEnd);
  const ended = (l: Lesson) => new Date(l.end) <= now;
  // on a busy day, show what's on now and next; the rest is a link to the calendar
  const ahead = lessons.filter((l) => !ended(l));
  const listed = pick || lessons.length <= ROWS ? lessons : ahead.length ? ahead.slice(0, ROWS) : lessons.slice(-ROWS);
  const hiddenDone = lessons.filter((l) => ended(l) && !listed.includes(l)).length, hiddenLater = lessons.length - listed.length - hiddenDone;
  const unmarked = groupLessons(rows.filter((b) => b.status === "confirmed" && new Date(b.end_at) <= now), providers).reverse(); // newest first
  const queue = chats.waiting; // longest wait first
  // until customers' messages are saved here, we can't tell if someone we replied to has written back, so don't say "all answered"
  const unsure = messagesHere(w.replies) ? 0 : chats.replied;
  const total = clashes.length + followUps.length + unmarked.length;

  const time = (iso: string) => new Intl.DateTimeFormat("en-SG", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)).toLowerCase();
  const date = (d: Date) => new Intl.DateTimeFormat("en-SG", { timeZone: tz, weekday: "short", day: "numeric", month: "short" }).format(d);
  const when = (iso: string) => { const d = ymdIn(tz, new Date(iso)); return `${d === todayYmd ? "Today" : d === addDays(todayYmd, -1) ? "Yesterday" : date(new Date(iso))}, ${time(iso)}`; };
  const open = (l: Lesson) => `/dashboard/calendar?v=day&d=${ymdIn(tz, new Date(l.start))}&b=${l.bookings[0].id}`;
  const person = (id: string | null) => (id ? `/dashboard/customers/${id}` : "/dashboard/customers");
  const hour = minutesIn(tz, now) / 60;
  const flash = m ? FLASH[m] : undefined;

  const closedToday = closed.find((c) => c.day === (pick ?? todayYmd)), closedTomorrow = closed.find((c) => c.day === tomorrowYmd);
  const shut = (c: { start_time?: string | null; end_time?: string | null }) => (c.start_time && c.end_time ? `closed ${clock(c.start_time)} to ${clock(c.end_time)}` : "closed");
  const tomorrowText = [closedTomorrow && shut(closedTomorrow), tomorrow.length > 0 && `${pl(tomorrow.length, session, sessions)}, first at ${time(tomorrow[0].start)}`].filter(Boolean).join(" · ") || `no ${sessions}`;

  const tag = (l: Lesson) =>
    l.bookings.every((b) => b.status === "attended") ? <span className="tag teal">Attended</span>
    : l.bookings.every((b) => b.status === "no_show") ? <span className="tag red">No-show</span>
    : ended(l) ? <span className="tag">Done</span>
    : new Date(l.start) <= now ? <span className="tag teal">Now</span>
    : l.trial ? <span className="tag amber">Trial</span> : null;
  const more = (n: number, what: string, href: string) => n > SHOWN && <li><a className="need-more" href={href}>{n - SHOWN} more {what}</a></li>;

  // brand new, nothing booked yet: the setup list comes first, and the standard page below it is short, not a page of zeros
  const isNew = manager && !pick && bookings.length === 0;
  const usual = standardToday(hub.role), standard = isNew ? { ...usual, cells: usual.cells.filter((c) => c.id === "todo" || c.id === "lessons") } : usual;
  const mineToday = hub.prefs[layoutKey(w.id)] ? readToday(hub.prefs[layoutKey(w.id)], hub.role) : standard;
  const on = (id: string) => mineToday.cells.some((c) => c.id === id);
  // an invoice on a monthly plan is due on its next instalment's date, not on the last one
  const bills = (unpaid.data ?? []).map((x) => {
    const plan = [...x.invoice_instalments].sort((a, b) => a.seq - b.seq), next = plan.length ? nextInstalment(planWithState(plan, Number(x.paid_cents), todayYmd)) : null;
    return { id: x.id, name: x.customer_name, due: next?.dueOn ?? x.due_on, owes: Number(x.total_cents) - Number(x.paid_cents) };
  }).sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9"));
  const lateBills = bills.filter((x) => x.due && x.due < todayYmd).length;

  /* ───── the numbers ───── */
  const DAY = 86400000;
  const at = (b: ContactBooking) => new Date(b.start_at).getTime();
  const kept = (b: ContactBooking) => b.status !== "cancelled" && b.status !== "late_cancelled";
  const between = (from: number, until: number) => bookings.filter((b) => at(b) >= from && at(b) < until);
  // one lesson can hold several people: same service, person and start
  const count = (from: number, until: number) => new Set(between(from, until).filter(kept).map((b) => `${b.service?.name}|${b.provider?.name}|${b.start_at}`)).size;

  const monday = week[0].ymd;
  const mondayOf = (back: number) => midnight(addDays(monday, -7 * back), tz).getTime();
  const perWeek = Array.from({ length: 8 }, (_, i) => {
    const back = 7 - i, start = mondayOf(back), name = date(new Date(start)).replace(/^\w+,? /, "");
    return { label: name, tip: back ? `Week from ${name}` : "This week", value: count(start, mondayOf(back - 1)) };
  });
  /* one period for every number, against the one before (a day is compared with the same weekday last week) */
  const days = pick ? 1 : PERIODS.find(([d]) => String(d) === picked)?.[0] ?? 7;
  const shift = days === 1 ? 7 : days;
  const from = midnight(addDays(pick ?? todayYmd, 1 - days), tz).getTime(), dayEnd = day.end.getTime();
  const upTo = Math.min(now.getTime(), dayEnd); // a past date counts as a whole day
  const earlier = (ms: number) => ms - shift * DAY;
  const price = new Map((priced.data ?? []).map((x) => [x.name as string, Number(x.price_cents) || 0]));
  const figures = (start: number, until: number, whole: number) => {
    const list = between(start, until), came = list.filter((b) => b.status === "attended"), missed = list.filter((b) => b.status === "no_show").length;
    return {
      lessons: count(start, whole), missed, marked: came.length + missed,
      turnUp: came.length + missed ? Math.round((came.length / (came.length + missed)) * 100) : null,
      cancelled: between(start, whole).filter((b) => !kept(b)).length,
      value: Math.round(came.reduce((sum, b) => sum + (price.get(b.service?.name ?? "") ?? 0), 0) / 100),
      joined: contacts.filter((c) => c.kind === "parent" && new Date(c.created_at).getTime() >= start && new Date(c.created_at).getTime() <= until).length,
      seen: new Set(list.filter((b) => b.status === "attended").map((b) => b.student_contact_id ?? b.student_name)).size,
    };
  };
  const cur = figures(from, upTo, dayEnd), prev = figures(earlier(from), earlier(upTo), earlier(dayEnd));
  const first = bookings.reduce((least, b) => Math.min(least, at(b)), Infinity);
  const comparable = !future && first < earlier(from) + DAY; // only when records go back over the whole earlier period
  const before = pick ? `the ${new Intl.DateTimeFormat("en-SG", { timeZone: tz, weekday: "long" }).format(day.start)} before` : days === 1 ? `last ${new Intl.DateTimeFormat("en-SG", { timeZone: tz, weekday: "long" }).format(now)}` : `the ${days} days before`;
  type Change = { text: string; tone?: "good" | "bad" } | null;
  const change = (a: number | null, b: number | null, unit: "%" | "pts" | "n", lessIsBetter = false): Change => {
    if (!comparable || a === null || b === null || (unit === "%" && !b)) return null;
    const d = unit === "%" ? Math.round(((a - b) / b) * 100) : a - b;
    if (!d) return { text: "Same as" };
    return { text: `${d > 0 ? "▲" : "▼"} ${Math.abs(d)}${unit === "%" ? "%" : unit === "pts" ? (Math.abs(d) === 1 ? " point" : " points") : ""} vs`, tone: d > 0 !== lessIsBetter ? "good" : "bad" };
  };
  const running = new Set(rows.filter((b) => new Date(b.end_at) > now).map((b) => b.id)); // still going on, so nothing to mark yet
  const pending = between(from, upTo).filter((b) => b.status === "confirmed" && !running.has(b.id)).length; // these count for nothing until someone marks them
  const report = manager ? `/dashboard/reports?days=${days === 30 ? 90 : 30}` : undefined;
  const span1 = pick ? "that day" : "in this period";
  const kpis: { label: string; value: string | number; change: Change; none: string; href?: string }[] = [
    { label: v.sessions, value: cur.lessons, change: change(cur.lessons, prev.lessons, "%"), none: `booked ${span1}`, href: pick ? `/dashboard/calendar?v=day&d=${pick}` : "/dashboard/calendar" },
    { label: "Turned up", value: cur.turnUp === null ? "–" : `${cur.turnUp}%`, change: change(cur.turnUp, prev.turnUp, "pts"), none: cur.marked ? pl(cur.missed, "no-show", "no-shows") : "nothing marked yet", href: report },
    lead
      ? { label: `New ${v.contacts.toLowerCase()}`, value: cur.joined, change: change(cur.joined, prev.joined, "n"), none: `joined ${span1}`, href: "/dashboard/customers" }
      : { label: `${v.clients} seen`, value: cur.seen, change: change(cur.seen, prev.seen, "n"), none: "marked as attended" },
    manager && [...price.values()].some((x) => x > 0)
      ? { label: "Value attended", value: `$${cur.value.toLocaleString("en-SG")}`, change: pending ? null : change(cur.value, prev.value, "%"), none: pending ? `${pending} not marked yet` : "at your list prices", href: report }
      : { label: "Cancelled", value: cur.cancelled, change: change(cur.cancelled, prev.cancelled, "n", true), none: span1, href: report },
  ];

  /* how full: this week by day, and the week ahead for finding gaps to fill */
  const mine = tutor ? providers.find((x) => x.user_id === hub.userId)?.id ?? "none" : undefined;
  const ahead7 = Array.from({ length: 7 }, (_, i) => addDays(todayYmd, i + 1));
  const load = await fullness(w, pick ?? todayYmd, pick ?? ahead7[6], rows, mine);
  const rooms = [todayYmd, ...ahead7.slice(0, 6)].map((ymd) => ({ ymd, ...load(ymd), name: ymd === todayYmd ? "Today" : date(midnight(ymd, tz)).slice(0, 3) }));
  const openMin = rooms.reduce((n, d) => n + d.open, 0), bookedMin = rooms.reduce((n, d) => n + d.booked, 0);
  const share = (d: { open: number; booked: number }) => (d.open ? Math.round((d.booked / d.open) * 100) : 0);
  const that = pick ? load(pick) : null;
  const dropped = pick ? between(from, dayEnd).filter((b) => !kept(b)).sort((a, b) => at(a) - at(b)) : [];
  const hoursFree = Math.round(rooms.reduce((n, d) => n + d.free, 0) / 60);

  // came in the last 60 days, with nothing booked next: the ones to ring
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const family = (b: ContactBooking) => b.parent_contact_id ?? byId.get(b.student_contact_id ?? "")?.parent_id ?? b.student_contact_id;
  const recent = new Map<string, { last: number; next: boolean }>();
  for (const b of bookings.filter(kept)) {
    const id = family(b);
    if (!id || at(b) < now.getTime() - 60 * DAY) continue;
    const r = recent.get(id) ?? { last: 0, next: false };
    if (at(b) > now.getTime()) r.next = true; else r.last = Math.max(r.last, at(b));
    recent.set(id, r);
  }
  // who is coming next, today or later this week
  const coming = pick ? undefined : within(day.start, midnight(addDays(todayYmd, 8), tz)).find((l) => !ended(l) && l.bookings.some((b) => b.status === "confirmed"));
  const comingRow = coming && bookings.find((b) => b.id === coming.bookings[0].id);
  const comingPhone = coming?.bookings.length === 1 && lead && comingRow ? byId.get(family(comingRow) ?? "")?.phone : null;
  // came for a trial in the last 30 days and has booked nothing since: the likeliest to join, if someone asks
  const who = (b: ContactBooking) => b.student_contact_id ?? `${b.parent_contact_id}|${b.student_name}`;
  const trials = !lead || pick ? [] : [...new Map(bookings
    .filter((b) => b.service?.is_trial && (b.status === "attended" || b.status === "confirmed") && at(b) >= now.getTime() - 30 * DAY && at(b) < now.getTime() && !running.has(b.id))
    .filter((b) => !bookings.some((x) => x.id !== b.id && kept(x) && at(x) > at(b) && who(x) === who(b)))
    .map((b) => [who(b), b] as const)).values()]
    .map((b) => ({ b, c: byId.get(family(b) ?? "") })).filter((x) => !x.c || x.c.status === "active").sort((x, y) => at(x.b) - at(y.b));
  const trialFamilies = new Set(trials.map((x) => x.c?.id)); // listed once, not in "nothing booked next" as well
  const quiet = [...recent].filter(([id, r]) => !trialFamilies.has(id) && r.last && !r.next && byId.get(id)?.status === "active").map(([id, r]) => ({ c: byId.get(id)!, last: r.last })).sort((a, b) => a.last - b.last);

  /* worth knowing: plain sentences worked out from the numbers, each with something to do. Only when there's enough to go on. */
  const tips: { title: string; text: string; go: string; href: string }[] = [];
  if (lead && !pick) {
    const month = between(now.getTime() - 30 * DAY, now.getTime()), monthBefore = between(now.getTime() - 60 * DAY, now.getTime() - 30 * DAY);
    const misses = (list: ContactBooking[]) => list.filter((b) => b.status === "no_show");
    const byFamily = new Map<string, number>();
    for (const b of [...misses(month), ...misses(monthBefore)]) { const id = family(b); if (id) byFamily.set(id, (byFamily.get(id) ?? 0) + 1); }
    const worst = [...byFamily].filter(([id]) => byId.has(id)).sort((a, b) => b[1] - a[1])[0];
    if (worst && worst[1] > 1) tips.push({ title: `${byId.get(worst[0])!.name} keeps missing ${sessions}`, text: `${worst[1]} no-shows in the last 60 days. A quick call may help.`, go: `Open ${solo ? v.client.toLowerCase() : "customer"}`, href: person(worst[0]) });

    const gap = ahead7.map((ymd) => ({ ymd, ...load(ymd) })).filter((d) => d.open >= 120).sort((a, b) => a.booked / a.open - b.booked / b.open)[0];
    if (gap && share(gap) < 50) tips.push({ title: `${date(midnight(gap.ymd, tz))} is your emptiest day`, text: `${share(gap)}% full, with about ${Math.round(gap.free / 60)} hours free to fill.`, go: "See the day", href: `/dashboard/calendar?v=day&d=${gap.ymd}` });

    const m1 = misses(month).length, m0 = misses(monthBefore).length;
    if (m1 >= 3 && m1 > m0 && first < now.getTime() - 60 * DAY) tips.push({ title: "No-shows went up", text: `${m1} in the last 30 days, from ${m0} in the 30 before.`, go: manager ? "See reports" : "Open calendar", href: manager ? "/dashboard/reports?days=30" : "/dashboard/calendar" });

    const held = month.filter(kept), slots = new Map<string, number>();
    const slotName = new Intl.DateTimeFormat("en-SG", { timeZone: tz, weekday: "long", hour: "numeric", hour12: true });
    for (const b of held) { const k = slotName.format(new Date(b.start_at)); slots.set(k, (slots.get(k) ?? 0) + 1); }
    const top = [...slots].sort((a, b) => b[1] - a[1])[0];
    if (held.length >= 20 && top) tips.push({ title: `${top[0].replace(",", "")} is your busiest time`, text: `${top[1]} bookings in the last 30 days. Worth adding a slot if people ask for it.`, go: manager ? "See reports" : "Open calendar", href: manager ? "/dashboard/reports?days=30" : "/dashboard/calendar" });
  }
  // the setup list stays after the first booking, with only what is left, until it is all done or put away
  const setup = manager && !pick && (isNew || hub.prefs[setupKey(w.id)] !== "off") ? await setupSteps(w) : null;
  const steps = isNew || setup?.some((x) => !x.done) ? setup : null;
  const stepsDone = steps?.filter((x) => x.done).length ?? 0, nextStep = steps?.find((x) => !x.done);

  /* ───── one row per person, across the hours that matter today ───── */
  const mins = (iso: string) => minutesIn(tz, new Date(iso));
  const length = (l: Lesson) => (new Date(l.end).getTime() - new Date(l.start).getTime()) / 60000;
  let h0 = 9 * 60, h1 = 21 * 60;
  if (lessons.length) {
    h0 = Math.floor(Math.min(...lessons.map((l) => mins(l.start))) / 60) * 60;
    h1 = Math.min(24 * 60, Math.max(h0 + 8 * 60, Math.ceil(Math.max(...lessons.map((l) => mins(l.start) + length(l))) / 60) * 60));
  }
  const span = h1 - h0, nowMin = minutesIn(tz, now);
  const pos = (n: number) => `${((n / span) * 100).toFixed(2)}%`;
  const ticks = Array.from({ length: span / 60 }, (_, i) => h0 + i * 60);
  const lanes = [...providers, ...new Map(lessons.filter((l) => !providers.some((p) => p.id === l.providerId)).map((l) => [l.providerId, { id: l.providerId, name: l.provider?.name ?? "Unassigned" }])).values()];
  const showLanes = lead && !solo && lanes.length > 1 && lessons.length > 0;

  // beside the to-dos on a normal day; on one date the lessons list is the long side, so it goes under the to-dos
  const newOnes = lead && (
    <section className="panel" aria-label="New enquiries">
      <header><span>New enquiries</span><span className="note">{pick ? "that day" : "last 24 hours"}</span></header>
      {enquiries.length === 0 ? <div className="empty small"><p>{pick ? "None that day." : "None yet. New trial bookings and enquiries show here."}</p></div> : enquiries.slice(0, 5).map((x, i) => (
        <a className="slot" key={i} href={person(x.contactId)}>
          <time dateTime={x.at}>{time(x.at)}</time>
          <div><b>{x.name}</b><p>{x.text}</p></div>
          <span className={`tag ${x.kind === "Trial" ? "amber" : "teal"}`}>{x.kind}</span>
        </a>
      ))}
      {enquiries.length > 5 && <a className="need-more" href="/dashboard/customers">{enquiries.length - 5} more</a>}
    </section>
  );

  const waitingList = (
    <ul className="needs">
      {queue.slice(0, 6).map((x, i) => (
        <li className="need" key={x.contactId ?? i}>
          <span className="av" aria-hidden>{x.name.split(/\s+/).map((y) => Array.from(y)[0]).slice(0, 2).join("").toUpperCase()}</span>
          <div><b>{x.name}</b><p className="said">{x.quote ? `“${x.text}”` : x.text}</p></div>
          <span className="waited">{x.waitMin < 1 ? "Just now" : `Waiting ${ago(x.waitMin)}`}</span>
          <span className="acts">
            {x.phone && <a className="btn sm primary" href={`https://wa.me/${waNumber(x.phone)}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${x.name}`}>WhatsApp</a>}
            {x.phone && <a className="btn sm" href={`tel:${x.phone.replace(/[^\d+]/g, "")}`} aria-label={`Call ${x.name}`}>Call</a>}
            <a className="btn sm" href={person(x.contactId)} aria-label={`Open ${x.name}`}>Open</a>
          </span>
        </li>
      ))}
      {queue.length > 6 && <li><span className="need-more">{queue.length - 6} more waiting</span></li>}
    </ul>
  );

  /* ───── each part of the page. On a normal day the person chooses which ones show, and in what order (Board.tsx) ───── */
  const numbers = (
    <section className="kpis" aria-label="The numbers">
      {kpis.map((k) => {
        const inside = <><small>{k.label}</small><strong><Rolling value={String(k.value)} /></strong>{k.change ? <span className="vs"><b className={k.change.tone}>{k.change.text}</b> {before}</span> : <span>{k.none}</span>}</>;
        return k.href ? <a className="kpi" key={k.label} href={k.href}>{inside}</a> : <div className="kpi" key={k.label}>{inside}</div>;
      })}
    </section>
  );
  const replies = lead && (
    <section className={`panel replies${queue.length ? " hot" : ""}`} id="replies" aria-label="Waiting for your reply">
      <header><span>Waiting for your reply{queue.length > 0 && <span className="badge">{queue.length}</span>}</span><span className="note">{queue.length ? "Reply in the Inbox" : unsure ? "Replied" : "All answered"}</span></header>
      {unsure > 0 && <p className="none">{unsure === 1 ? "1 chat you replied to is" : `${unsure} chats you replied to are`} still open. If they write back, it doesn&apos;t show here yet. It goes to your Telegram staff chat, if you have one.</p>}
      {queue.length === 0 ? !unsure && <p className="none">No one is waiting. When someone asks the bot for a person, they show here until you reply.</p> : waitingList}
    </section>
  );
  const todo = (
    <section className="panel" id="needs" aria-label="To do">
      <header><span>To do</span>{total > 0 && <span className="note">{total}</span>}</header>
      {total === 0 ? (
        <div className="empty"><h3>{pick ? "Nothing to do for this day" : "All caught up"}</h3><p>{lead ? `Follow-ups, ${sessions} to mark and closed-day clashes show up here.` : `Follow-ups and ${sessions} to mark show up here.`}</p></div>
      ) : (
        <ul className="needs">
          {clashes.slice(0, SHOWN).map(({ c, rows: r }) => {
            const n = groupLessons(r, providers).length;
            return (
              <Need key={c.id} dot="red" title={`${pl(n, session, sessions)} booked while you're closed`} sub={[date(midnight(c.day, tz)), c.reason].filter(Boolean).join(" · ")}>
                <a className="btn sm" href="/dashboard/calendar?closed=1">Review</a>
              </Need>
            );
          })}
          {more(clashes.length, "closed days to review", "/dashboard/calendar?closed=1")}
          {followUps.slice(0, SHOWN).map((x) => {
            const late = new Date(x.due_at) < day.start;
            return (
              <Need key={x.id} dot="amber" late={late} title={x.title} sub={`Follow-up · ${x.contact?.name ?? v.client} · ${late ? `was due ${date(new Date(x.due_at))}` : "due today"}`}>
                <a className="btn sm" href={person(x.contact_id)}>Open</a>
                <form action={setFollowUpDone}>
                  <input type="hidden" name="id" value={x.contact_id} /><input type="hidden" name="fu" value={x.id} />
                  <input type="hidden" name="done" value="1" /><input type="hidden" name="from" value="today" />{pick && <input type="hidden" name="d" value={pick} />}
                  <Submit className="btn sm" aria-label={`Done: ${x.title}`}>Done</Submit>
                </form>
              </Need>
            );
          })}
          {more(followUps.length, "follow-ups due", "/dashboard/customers")}
          {unmarked.length > 0 && (
            <li>
              <details className="need-group" open={mark === "1" || total === unmarked.length}>
                <summary><span className="dot" style={{ background: "var(--amber)" }} aria-hidden /><span><b>{pl(unmarked.length, session, sessions)} to mark</b><small>Record attendance to keep reports accurate</small></span><span className="btn sm when-shut">Mark</span><span className="btn sm when-open">Hide</span></summary>
                <ul>
                  {unmarked.slice(0, 10).map((l) => {
                    const one = l.bookings.length === 1 ? l.bookings[0] : null;
                    return (
                      <Need key={l.key} dot="amber" title={one ? `Did ${one.name} attend?` : `Who attended ${l.title}?`} sub={[one && l.title, when(l.start), !one && `${l.bookings.length} to mark`].filter(Boolean).join(" · ")}>
                        {one ? (
                          ([["attended", "Yes"], ["no_show", "No"]] as const).map(([status, label]) => (
                            <form action={markBooking} key={status}>
                              <input type="hidden" name="id" value={one.id} /><input type="hidden" name="status" value={status} /><input type="hidden" name="back" value={`/dashboard?${pick ? `d=${pick}` : `p=${days}`}&mark=1`} />
                              <Submit className="btn sm" aria-label={`${label}: ${one.name}, ${when(l.start)}`}>{label}</Submit>
                            </form>
                          ))
                        ) : <a className="btn sm" href={open(l)}>Mark</a>}
                      </Need>
                    );
                  })}
                  {unmarked.length > 10 && <li><a className="need-more" href="/dashboard/calendar">{unmarked.length - 10} more</a></li>}
                </ul>
              </details>
            </li>
          )}
        </ul>
      )}
    </section>
  );
  const trialList = lead && (
    <section className="panel" aria-label="Trials to follow up">
      <header><span>Trials to follow up</span><span className="note">{trials.length ? `${trials.length} came, nothing booked since` : "last 30 days"}</span></header>
      {trials.length === 0 ? <div className="empty small"><p>No follow-ups needed. Customers who attended a trial but have not booked again appear here.</p></div> : (
        <ul className="needs">
          {trials.slice(0, 5).map(({ b, c }) => (
            <Need key={b.id} dot="amber" title={c && c.name !== b.student_name ? `${b.student_name} (${c.name})` : b.student_name} sub={[b.service?.name, date(new Date(b.start_at)), !solo && b.provider?.name].filter(Boolean).join(" · ")}>
              {c?.phone && <a className="btn sm" href={`https://wa.me/${waNumber(c.phone)}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${c.name}`}>WhatsApp</a>}
              <a className="btn sm" href={person(c?.id ?? null)} aria-label={`Open ${c?.name ?? b.student_name}`}>Open</a>
            </Need>
          ))}
          {trials.length > 5 && <li><a className="need-more" href="/dashboard/customers">{trials.length - 5} more</a></li>}
        </ul>
      )}
    </section>
  );
  const lessonList = (
    <section className="panel" aria-label={pick ? v.sessions : `${v.sessions} today`}>
      <header><span>{pick ? v.sessions : lead && !solo ? `Today's ${sessions}` : `Your ${sessions} today`}</span><a className="btn sm ghost" href={pick ? `/dashboard/calendar?v=day&d=${pick}` : "/dashboard/calendar"}>Calendar →</a></header>
      {closedToday && <div className="day-foot">{pick && !future ? "You were" : "You're"} {shut(closedToday)} {pick ? "this day" : "today"}{closedToday.reason ? ` · ${closedToday.reason}` : ""}</div>}
      {lessons.length === 0 ? (
        <div className="empty small"><h3>No {sessions} {pick ? "this day" : "today"}</h3>{w.slug && lead && !pick && <p>Your booking page: <a href={`/${w.slug}`}>/{w.slug}</a></p>}</div>
      ) : listed.map((l) => (
        <a className={`slot${ended(l) ? " past" : new Date(l.start) <= now ? " now" : ""}`} key={l.key} href={open(l)}>
          <time dateTime={l.start}>{time(l.start)}</time>
          <div>
            <b>{l.title}</b>
            <p>{!tutor && !solo && l.provider && <><i className="dot" style={{ background: tintFor(providers, l.providerId).bd }} /> {l.provider.name} · </>}{l.students.length > 2 ? pl(l.students.length, v.client.toLowerCase(), v.clients.toLowerCase()) : l.students.join(", ")}</p>
          </div>
          {tag(l)}
        </a>
      ))}
      {lessons.length > listed.length && <a className="need-more" href="/dashboard/calendar?v=day">{[hiddenDone && `${hiddenDone} earlier`, hiddenLater && `${hiddenLater} later`].filter(Boolean).join(" · ")}</a>}
      {dropped.map((b) => (
        <a className="slot past" key={b.id} href={person(family(b) ?? null)}>
          <time dateTime={b.start_at}>{time(b.start_at)}</time>
          <div><b>{b.service?.name ?? v.session}</b><p>{[!tutor && !solo && b.provider?.name, b.student_name].filter(Boolean).join(" · ")}</p></div>
          <span className="tag">Cancelled</span>
        </a>
      ))}
      {!pick && <div className="day-foot">Tomorrow: {tomorrowText}</div>}
    </section>
  );
  const matches = solo && lead && !pick && (
    <section className="panel">
      <header><span>Match requests</span><span className="note">Soon</span></header>
      <div className="empty small"><p>Kopi Labs will send you new customers who need what you offer.</p></div>
    </section>
  );
  const trend = <Trend title={`${v.sessions} each week`} what="Monday to Sunday" note="Last 8 weeks" unit={sessions} data={perWeek} />;
  const capacity = (
    <section className="panel" aria-label="How full the next 7 days are">
      <header><span>Schedule capacity</span>{openMin > 0 && <span className="note">{share({ open: openMin, booked: bookedMin })}% of the next 7 days</span>}</header>
      {openMin === 0 ? <div className="empty small"><p>{closed.length ? "No open hours in the next 7 days." : "Set working hours, and this shows how full each day is."}</p>{manager && <a className="btn sm" href="/dashboard/settings?s=hours">Working hours</a>}</div> : (
        <div className="full">
          {rooms.map((d) => (
            <a key={d.ymd} className={d.ymd === todayYmd ? "on" : undefined} href={`/dashboard/calendar?v=day&d=${d.ymd}`} aria-label={d.open ? `${d.name}: ${share(d)}% full` : `${d.name}: closed`}>
              <span>{d.name === "Today" ? date(now).slice(0, 3) : d.name}</span><span className="room"><i style={{ width: `${share(d)}%` }} /></span><b>{d.open ? `${share(d)}%` : "Off"}</b>
            </a>
          ))}
          <p>About {pl(hoursFree, "hour", "hours")} still free to book.</p>
        </div>
      )}
    </section>
  );
  const highlights = tips.length > 0 && (
    <section aria-label="Highlights">
    <h3 className="block-title">Highlights</h3>
    <div className="tiles">
      {tips.slice(0, 3).map((t) => <a className="tip-card" key={t.title} href={t.href}><b>{t.title}</b><p>{t.text}</p><span>{t.go} →</span></a>)}
    </div>
    </section>
  );
  const lanesPanel = showLanes && (
    <section className="panel" aria-label={`${pick ? "The day" : "Today"} by ${v.provider.toLowerCase()}`}>
      <header><span>{pick ? "The day" : "Today"} by {v.provider.toLowerCase()}</span><a className="btn sm ghost" href={`/dashboard/calendar?v=day&d=${pick ?? todayYmd}`}>Open day →</a></header>
      <div className="lanes-wrap">
        <div className="lanes" style={{ ["--hours" as string]: ticks.length }}>
          <div className="lane lhead"><span /><div className="track">{ticks.map((t) => <span key={t} className="tick" style={{ left: pos(t - h0) }}>{hourLabel(t)}</span>)}</div></div>
          {lanes.map((p) => (
            <div className="lane" key={p.id ?? "none"}>
              <span className="nm"><i className="dot" style={{ background: tintFor(providers, p.id).bd }} />{p.name}</span>
              <div className="track">
                {lessons.filter((l) => l.providerId === p.id).map((l) => {
                  const t = tintFor(providers, l.providerId);
                  return <a key={l.key} className={`blk${ended(l) ? " past" : ""}`} href={open(l)} title={`${time(l.start)} ${l.title}`} style={{ left: pos(mins(l.start) - h0), width: `calc(${pos(Math.max(30, length(l)))} - 3px)`, background: t.bg, borderColor: t.bd, color: t.tx }}>{l.title}</a>;
                })}
              </div>
            </div>
          ))}
          {!pick && nowMin >= h0 && nowMin <= h1 && <div className="nowl" style={{ left: `calc(var(--pad) + 120px + (100% - 2 * var(--pad) - 120px) * ${((nowMin - h0) / span).toFixed(4)})` }} aria-hidden />}
        </div>
      </div>
    </section>
  );
  const quietList = lead && (
    <section className="panel" aria-label="Nothing booked next">
      <header><span>Nothing booked next</span><span className="note">{quiet.length ? `${quiet.length} came in the last 60 days` : ""}</span></header>
      {quiet.length === 0 ? <div className="empty small"><p>No follow-ups needed. Recent customers with no upcoming {session} appear here.</p></div> : quiet.slice(0, 5).map((x) => (
        <a className="slot quiet" key={x.c.id} href={person(x.c.id)}><div><b>{x.c.name}</b></div><span className="note">last came {date(new Date(x.last))}</span></a>
      ))}
      {quiet.length > 5 && <a className="need-more" href="/dashboard/customers">{quiet.length - 5} more</a>}
    </section>
  );
  const nextUp = !pick && (
    <section className="panel" aria-label="Next up">
      <header><span>Next up</span>{coming && <span className="note">{new Date(coming.start) <= now ? "On now" : when(coming.start)}</span>}</header>
      {!coming ? <div className="empty small"><p>No {sessions} in the next 7 days.</p></div> : (
        <div className="nextup">
          <strong>{coming.title}</strong>
          <p>{coming.students.join(", ")}</p>
          <p>{time(coming.start)} to {time(coming.end)}{!tutor && !solo && coming.provider && ` with ${coming.provider.name}`}</p>
          <span className="acts">
            <a className="btn sm primary" href={open(coming)}>Open</a>
            {comingPhone && <a className="btn sm" href={`https://wa.me/${waNumber(comingPhone)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
          </span>
        </div>
      )}
    </section>
  );
  const toCollect = manager && !pick && (
    <section className="panel" aria-label="Money to collect">
      <header><span>Money to collect</span><a className="btn sm ghost" href="/dashboard/invoices?tab=unpaid">Invoices →</a></header>
      {billsFailed ? <div className="empty small"><p>Your invoices didn&apos;t load. Refresh the page to try again.</p></div> : bills.length === 0 ? <div className="empty small"><p>Nothing to collect. Unpaid invoices show here.</p></div> : (
        <>
          <div className="nextup"><strong>{money(bills.reduce((n, x) => n + x.owes, 0))}</strong><p>{pl(bills.length, "invoice", "invoices")} unpaid{lateBills > 0 && <>, <b className="wait">{lateBills} overdue</b></>}</p></div>
          {bills.slice(0, 4).map((x) => (
            <a className="slot quiet" key={x.id} href={`/dashboard/invoices/${x.id}`}><div><b>{x.name}</b><p className={x.due && x.due < todayYmd ? "wait" : undefined}>{x.due ? `${x.due < todayYmd ? "Was due" : "Due"} ${date(midnight(x.due, tz))}` : "No due date"}</p></div><b>{money(x.owes)}</b></a>
          ))}
        </>
      )}
    </section>
  );
  const parts: Record<string, ReactNode> = { numbers, replies, next: nextUp, money: toCollect, todo, lessons: lessonList, trials: trialList, enquiries: newOnes, trend, capacity, highlights, lanes: lanesPanel, quiet: quietList };
  const badges: Record<string, number> = { inbox: queue.length, paid: bills.length };
  const link = w.slug && lead ? `${linkBase((await headers()).get("host"))}/${w.slug}` : null;

  return (
    <Shell hub={hub} v={v} waiting={queue.length}>
      <div className="top">
        <h1>{pick ? "One day" : "Today"}</h1>
        {!pick && <Customise />}
      </div>
      <div className="content">
        {flash && <Flash key={Date.now()} text={flash[0]} ok={flash[1]} />}
        <div className={`cal-band${look.pattern && look.theme !== "plain" ? " tiled" : ""}`}>
          <div className="cal-title">
            <h2>{pick ? new Intl.DateTimeFormat("en-SG", { timeZone: tz, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(day.start) : `Good ${hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}`}</h2>
            {pick ? (
              <p>{lessons.length ? pl(lessons.length, session, sessions) : `No ${sessions}`}{that!.open > 0 && ` · ${share(that!)}% full`} · <a href="/dashboard">Back to today</a></p>
            ) : (
              <p>{date(now)} · {lessons.length ? `${pl(lessons.length, session, sessions)} today` : `no ${sessions} today`}
                {queue.length > 0 && <> · <a className="hot" href={on("replies") ? "#replies" : "/dashboard/inbox"}>{queue.length} waiting for your reply</a></>}
                {total > 0 ? <> · {on("todo") ? <a href="#needs">{pl(total, "thing", "things")} to do</a> : `${pl(total, "thing", "things")} to do`}</> : queue.length === 0 && !unsure && " · nothing needs you"}</p>
            )}
          </div>
          {(!isNew || on("numbers")) && (
            <div className="day-tools">
              {(pick || on("numbers")) && <nav className="pills" aria-label="Period for the numbers">{PERIODS.map(([d, label]) => <BusyLink key={d} href={`/dashboard?p=${d}`} scroll={false} prefetch={false} aria-pressed={!pick && d === days}>{label}</BusyLink>)}</nav>}
              <div className="day-step">
                {pick && <a className="btn sm" href={`/dashboard?d=${addDays(pick, -1)}`} aria-label="Day before">‹</a>}
                <DayPick key={pick ?? "none"} day={pick ?? undefined} />
                {pick && <a className="btn sm" href={`/dashboard?d=${addDays(pick, 1)}`} aria-label="Day after">›</a>}
              </div>
            </div>
          )}
        </div>

        {pick ? (
          <>
            {numbers}
            <div className="grid today-grid">
              <div className="col">{todo}{newOnes}</div>
              <div className="col">{lessonList}{matches}</div>
            </div>
            {lanesPanel}
          </>
        ) : (
          <>
            {steps && (
              <section className="panel" aria-label={isNew ? "Get ready for your first booking" : "Finish setting up"}>
            <header><span>{isNew ? "Get ready for your first booking" : "Finish setting up"}</span><span className="note">{stepsDone} of {steps.length} done</span>
              {!isNew && <form action={hideSetup}><Submit className="btn sm" title="You can finish in Settings at any time">Hide</Submit></form>}</header>
            <ul className="setup-list">
              {steps.filter((x) => isNew || !x.done).map((x) => (
                <li key={x.id}><a className={x.done ? "ok" : undefined} href={`/dashboard/settings?s=${x.id}`}><i aria-hidden>{x.done ? "✓" : ""}</i><span>{x.label}</span><span>{x.done ? "Done" : x === nextStep ? <span className="btn sm primary">Start</span> : "To do"}</span></a></li>
              ))}
              {isNew && <li><a href="/dashboard/calendar?new=1"><i aria-hidden /><span>Create your first booking</span><span>{nextStep ? "To do" : <span className="btn sm primary">Start</span>}</span></a></li>}
            </ul>
          </section>
            )}
            <Board saved={mineToday} standard={standard} nodes={parts} link={link}
              shortcuts={shortcutsFor(hub.role).filter((id) => id !== "share" || link).map((id) => ({ id, label: SHORTCUTS[id].label, about: SHORTCUTS[id].about, href: SHORTCUTS[id].href, icon: SHORTCUTS[id].icon, badge: badges[id] }))}
              widgets={widgetsFor(hub.role).filter((id) => id !== "lanes" || !solo).map((id) => ({ id, title: WIDGETS[id].title, about: WIDGETS[id].about, half: !!WIDGETS[id].half }))} />
            {matches}
          </>
        )}
      </div>
    </Shell>
  );
}
