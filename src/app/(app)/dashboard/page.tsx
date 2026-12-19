import type { ReactNode } from "react";
import {
  addDays, bookingsBetween, closedClashes, closedDaysOf, contactsAndBookings, dayRange, followUpsDue, getHub, midnight, minutesIn, newEnquiries, providersOf, vocab,
  waitingFor, weekDays, ymdIn, type BookingRow, type ContactBooking, type Enquiry, type Waiting,
} from "@/lib/hub";
import { groupLessons, hourLabel, tintFor, type Lesson } from "@/lib/calendar";
import { clock } from "@/lib/clock";
import { supabaseServer } from "@/lib/supabase";
import { createBusiness } from "../actions";
import { markBooking } from "./booking-actions";
import { setFollowUpDone } from "./contact-actions";
import { INDUSTRIES } from "@/lib/industries";
import { Logo } from "../Logo";
import { Flash } from "./Flash";
import { Bars, Trend } from "./reports/charts";
import { Shell } from "./Shell";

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
        <button className="btn primary block" type="submit">Create</button>
      </form>
    </main>
  );
}

/* ───── small helpers ───── */
const pl = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const ago = (min: number) => (min < 60 ? `${min} min` : min < 1440 ? pl(Math.floor(min / 60), "hour", "hours") : pl(Math.floor(min / 1440), "day", "days"));
const SHOWN = 4; // of each kind of to-do, so one long list never hides the others
const ROWS = 7; // lessons listed on a busy day

const FLASH: Record<string, [string, boolean]> = {
  marked: ["Marked. To change it, open it in the calendar.", true], fu_done: ["Follow-up done.", true],
  denied: ["You aren't allowed to do that.", false], failed: ["Something went wrong. Try again.", false], early: ["You can mark this once it has started.", false],
};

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
export default async function Today({ searchParams }: { searchParams: Promise<{ e?: string; m?: string }> }) {
  const { e, m } = await searchParams;
  const hub = await getHub();
  if (!hub.workspace) return <SetupForm error={e} />;

  const w = hub.workspace, tz = w.timezone;
  const v = vocab(w);
  const solo = w.type === "solo";
  const tutor = hub.role === "provider";
  const lead = !tutor; // owners, admins, front desk and solo owners look after everyone; a tutor only sees their own lessons
  const manager = hub.role === "owner" || hub.role === "admin"; // front desk doesn't see money
  const session = v.session.toLowerCase(), sessions = v.sessions.toLowerCase();

  const now = new Date();
  const day = dayRange(tz, now);
  const todayYmd = ymdIn(tz, now), tomorrowYmd = addDays(todayYmd, 1);
  const week = weekDays(tz, now);
  // a week back for attendance not marked yet, to the end of tomorrow
  const tomorrowEnd = midnight(addDays(todayYmd, 2), tz);
  const [providers, allRows, closed, followUps, waiting, enquiries, { contacts, bookings }, priced] = await Promise.all([
    providersOf(w),
    bookingsBetween(w, midnight(addDays(todayYmd, -7), tz), tomorrowEnd),
    closedDaysOf(w),
    followUpsDue(w, day.end, tutor ? hub.userId : undefined),
    lead ? waitingFor(w) : Promise.resolve([] as Waiting[]),
    lead ? newEnquiries(w) : Promise.resolve([] as Enquiry[]),
    contactsAndBookings(w), // a tutor only gets their own (row level security)
    manager ? (await supabaseServer()).from("services").select("name,price_cents").eq("workspace_id", w.id) : Promise.resolve({ data: [] }),
  ]);
  const clashes = lead ? (await closedClashes(w, closed)).filter((x) => !x.kept) : [];

  const rows = allRows.filter((b) => (b.status as string) !== "late_cancelled");
  const within = (from: Date, until: Date) => groupLessons(rows.filter((b: BookingRow) => new Date(b.start_at) >= from && new Date(b.start_at) < until), providers);
  const lessons = within(day.start, day.end);
  const tomorrow = within(day.end, tomorrowEnd);
  const ended = (l: Lesson) => new Date(l.end) <= now;
  // on a busy day, show what's on now and next; the rest is a link to the calendar
  const ahead = lessons.filter((l) => !ended(l));
  const listed = lessons.length <= ROWS ? lessons : ahead.length ? ahead.slice(0, ROWS) : lessons.slice(-ROWS);
  const hiddenDone = lessons.filter((l) => ended(l) && !listed.includes(l)).length, hiddenLater = lessons.length - listed.length - hiddenDone;
  const unmarked = groupLessons(rows.filter((b) => b.status === "confirmed" && new Date(b.end_at) <= now), providers).reverse(); // newest first
  const queue = [...waiting].sort((a, b) => b.waitMin - a.waitMin);
  const total = queue.length + clashes.length + followUps.length + unmarked.length;

  const time = (iso: string) => new Intl.DateTimeFormat("en-SG", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)).toLowerCase();
  const date = (d: Date) => new Intl.DateTimeFormat("en-SG", { timeZone: tz, weekday: "short", day: "numeric", month: "short" }).format(d);
  const when = (iso: string) => { const d = ymdIn(tz, new Date(iso)); return `${d === todayYmd ? "Today" : d === addDays(todayYmd, -1) ? "Yesterday" : date(new Date(iso))}, ${time(iso)}`; };
  const open = (l: Lesson) => `/dashboard/calendar?v=day&d=${ymdIn(tz, new Date(l.start))}&b=${l.bookings[0].id}`;
  const person = (id: string | null) => (id ? `/dashboard/customers/${id}` : "/dashboard/customers");
  const hour = minutesIn(tz, now) / 60;
  const flash = m ? FLASH[m] : undefined;

  const closedToday = closed.find((c) => c.day === todayYmd), closedTomorrow = closed.find((c) => c.day === tomorrowYmd);
  const shut = (c: { start_time?: string | null; end_time?: string | null }) => (c.start_time && c.end_time ? `closed ${clock(c.start_time)} to ${clock(c.end_time)}` : "closed");
  const tomorrowText = [closedTomorrow && shut(closedTomorrow), tomorrow.length > 0 && `${pl(tomorrow.length, session, sessions)}, first at ${time(tomorrow[0].start)}`].filter(Boolean).join(" · ") || `no ${sessions}`;

  const tag = (l: Lesson) =>
    l.bookings.every((b) => b.status === "attended") ? <span className="tag teal">Attended</span>
    : l.bookings.every((b) => b.status === "no_show") ? <span className="tag red">No-show</span>
    : ended(l) ? <span className="tag">Done</span>
    : new Date(l.start) <= now ? <span className="tag teal">Now</span>
    : l.trial ? <span className="tag amber">Trial</span> : null;
  const more = (n: number, what: string, href: string) => n > SHOWN && <li><a className="need-more" href={href}>{n - SHOWN} more {what}</a></li>;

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
  const perDay = week.map((d) => ({ ymd: d.ymd, today: d.today, name: date(d.start).slice(0, 3), value: count(d.start.getTime(), d.end.getTime()) }));
  const tallest = Math.max(1, ...perDay.map((d) => d.value));
  const thisWeek = perWeek[7].value, diff = thisWeek - perWeek[6].value;

  const month = now.getTime() - 30 * DAY;
  const last30 = between(month, now.getTime());
  const attended = last30.filter((b) => b.status === "attended"), missed = last30.filter((b) => b.status === "no_show"), cancelled = last30.filter((b) => !kept(b));
  const marked = attended.length + missed.length, outcomes = marked + cancelled.length;
  const price = new Map((priced.data ?? []).map((x) => [x.name as string, Number(x.price_cents) || 0]));
  const value = Math.round(attended.reduce((sum, b) => sum + (price.get(b.service?.name ?? "") ?? 0), 0) / 100);
  const joined = (from: number, until: number) => contacts.filter((c) => c.kind === "parent" && new Date(c.created_at).getTime() >= from && new Date(c.created_at).getTime() < until).length;
  const tally = (list: ContactBooking[], name: (b: ContactBooking) => string) => {
    const m2 = new Map<string, number>();
    for (const b of list) m2.set(name(b), (m2.get(name(b)) ?? 0) + 1);
    return [...m2].map(([label, n]) => ({ label, value: n })).sort((a, b) => b.value - a.value).slice(0, 5);
  };
  const popular = tally(last30.filter(kept), (b) => b.service?.name ?? "Other");
  const team = tally(between(mondayOf(0), mondayOf(-1)).filter(kept), (b) => b.provider?.name ?? "Unassigned");

  // came in the last 60 days, with nothing booked next: the ones to ring
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const recent = new Map<string, { last: number; next: boolean }>();
  for (const b of bookings.filter(kept)) {
    const id = b.parent_contact_id ?? byId.get(b.student_contact_id ?? "")?.parent_id ?? b.student_contact_id;
    if (!id || at(b) < now.getTime() - 60 * DAY) continue;
    const r = recent.get(id) ?? { last: 0, next: false };
    if (at(b) > now.getTime()) r.next = true; else r.last = Math.max(r.last, at(b));
    recent.set(id, r);
  }
  const quiet = [...recent].filter(([id, r]) => r.last && !r.next && byId.get(id)?.status === "active").map(([id, r]) => ({ c: byId.get(id)!, last: r.last })).sort((a, b) => a.last - b.last);

  const people = (list: Lesson[]) => new Set(list.flatMap((l) => l.students.map((x) => x.toLowerCase()))).size;
  const done = lessons.filter(ended).length, lateOnes = followUps.filter((x) => new Date(x.due_at) < day.start).length, trials = people(lessons.filter((l) => l.trial));
  const kpis: { label: string; value: string | number; sub: string; red?: boolean; href?: string }[] = [
    { label: `${v.sessions} today`, value: lessons.length, sub: lessons.length ? `${done} done · ${lessons.length - done} to go` : "nothing booked", href: "/dashboard/calendar?v=day" },
    { label: `${v.clients} today`, value: people(lessons), sub: trials ? `${trials} on a trial` : "no trials" },
    ...(lead ? [{ label: "Waiting for a reply", value: queue.length, sub: queue.length ? `longest ${ago(queue[0].waitMin)}` : "all clear", red: queue.length > 0, href: "#needs" }] : []),
    ...(lead ? [{ label: "Follow-ups due", value: followUps.length, sub: lateOnes ? `${lateOnes} late` : followUps.length ? "due today" : "all clear", red: lateOnes > 0, href: "#needs" }] : []),
    { label: `${v.sessions} this week`, value: thisWeek, sub: perWeek[6].value === 0 ? "Monday to Sunday" : diff === 0 ? "same as last week" : `${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} than last week`, href: "/dashboard/calendar" },
    ...(lead ? [{ label: `New ${v.contacts.toLowerCase()}`, value: joined(month, now.getTime() + 1), sub: `last 30 days · ${joined(month - 30 * DAY, month)} in the 30 before`, href: "/dashboard/customers" }] : []),
    { label: "Turned up", value: marked ? `${Math.round((attended.length / marked) * 100)}%` : "–", sub: marked ? `last 30 days · ${pl(missed.length, "no-show", "no-shows")}` : "nothing marked yet" },
    ...(lead ? [manager && value > 0
      ? { label: "Value attended", value: `$${value.toLocaleString("en-SG")}`, sub: "last 30 days, list prices" }
      : { label: "Cancelled", value: cancelled.length, sub: "last 30 days" }] : []),
  ];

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

  return (
    <Shell hub={hub} v={v} waiting={queue.length}>
      <div className="top">
        <h1>Today</h1>
        <span className="date">{date(now)}</span>
      </div>
      <div className="content">
        {flash && <Flash key={Date.now()} text={flash[0]} ok={flash[1]} />}
        <div className="hello">
          <h2>Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}</h2>
          <p>{lessons.length ? `${pl(lessons.length, session, sessions)} today` : `No ${sessions} today`} · {total ? `${pl(total, "thing needs", "things need")} you` : "nothing needs you"}</p>
        </div>

        <section className="kpis" aria-label="The numbers">
          {kpis.map((k) => {
            const inside = <><small>{k.label}</small><strong className={k.red ? "red" : undefined}>{k.value}</strong><span>{k.sub}</span></>;
            return k.href ? <a className="kpi" key={k.label} href={k.href}>{inside}</a> : <div className="kpi" key={k.label}>{inside}</div>;
          })}
        </section>

        <div className="grid today-grid">
          <Trend title={`${v.sessions} each week`} what="Monday to Sunday" note="Last 8 weeks" unit={sessions} data={perWeek} />
          <section className="panel" aria-label="This week by day">
            <header><span>This week</span><span className="note">{pl(thisWeek, session, sessions)}</span></header>
            <div className="wbars">
              {perDay.map((d) => (
                <a key={d.ymd} className={d.today ? "on" : undefined} href={`/dashboard/calendar?v=day&d=${d.ymd}`} aria-label={`${d.name}: ${pl(d.value, session, sessions)}`}>
                  <b>{d.value}</b><i style={{ height: `${(d.value / tallest) * 150}px` }} /><span>{d.name}</span>
                </a>
              ))}
            </div>
          </section>
        </div>

        <div className="grid today-grid">
          <div className="col">
            <section className="panel" id="needs" aria-label="Needs you">
              <header><span>Needs you</span>{total > 0 && <span className="note">{total}</span>}</header>
              {total === 0 ? (
                <div className="empty"><h3>All caught up</h3><p>{lead ? `People waiting for a reply, follow-ups and ${sessions} to mark show up here.` : `Follow-ups and ${sessions} to mark show up here.`}</p></div>
              ) : (
                <ul className="needs">
                  {queue.slice(0, SHOWN).map((x, i) => (
                    <Need key={`w${i}`} dot="red" late title={`${x.name} is waiting for a reply`} sub={`${ago(x.waitMin)} · ${x.text}`}>
                      <a className="btn sm primary" href={person(x.contactId)}>Open</a>
                    </Need>
                  ))}
                  {more(queue.length, "waiting for a reply", "/dashboard/customers")}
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
                          <input type="hidden" name="done" value="1" /><input type="hidden" name="from" value="today" />
                          <button className="btn sm" type="submit" aria-label={`Done: ${x.title}`}>Done</button>
                        </form>
                      </Need>
                    );
                  })}
                  {more(followUps.length, "follow-ups due", "/dashboard/customers")}
                  {unmarked.slice(0, SHOWN).map((l) => {
                    const one = l.bookings.length === 1 ? l.bookings[0] : null;
                    return (
                      <Need key={l.key} dot="amber" title={one ? `Did ${one.name} come?` : `Who came to ${l.title}?`} sub={[one && l.title, when(l.start), !one && `${l.bookings.length} to mark`].filter(Boolean).join(" · ")}>
                        {one ? (
                          ([["attended", "Yes"], ["no_show", "No"]] as const).map(([status, label]) => (
                            <form action={markBooking} key={status}>
                              <input type="hidden" name="id" value={one.id} /><input type="hidden" name="status" value={status} /><input type="hidden" name="back" value="/dashboard" />
                              <button className="btn sm" type="submit" aria-label={`${label}: ${one.name}, ${when(l.start)}`}>{label}</button>
                            </form>
                          ))
                        ) : <a className="btn sm" href={open(l)}>Mark</a>}
                      </Need>
                    );
                  })}
                  {more(unmarked.length, `${sessions} to mark`, "/dashboard/calendar")}
                </ul>
              )}
            </section>
          </div>

          <div className="col">
            <section className="panel" aria-label={`${v.sessions} today`}>
              <header><span>{lead && !solo ? `Today's ${sessions}` : `Your ${sessions} today`}</span><a className="btn sm ghost" href="/dashboard/calendar">Calendar →</a></header>
              {closedToday && <div className="day-foot">You&apos;re {shut(closedToday)} today{closedToday.reason ? ` · ${closedToday.reason}` : ""}</div>}
              {lessons.length === 0 ? (
                <div className="empty small"><h3>No {sessions} today</h3>{w.slug && lead && <p>Your booking page: <a href={`/${w.slug}`}>/{w.slug}</a></p>}</div>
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
              <div className="day-foot">Tomorrow: {tomorrowText}</div>
            </section>

            {solo && lead && (
              <section className="panel">
                <header><span>Match requests</span><span className="note">Soon</span></header>
                <div className="empty small"><p>Kopi Labs will send you new customers who need what you offer.</p></div>
              </section>
            )}
          </div>
        </div>

        {showLanes && (
          <section className="panel" aria-label={`Today by ${v.provider.toLowerCase()}`}>
            <header><span>Today by {v.provider.toLowerCase()}</span><a className="btn sm ghost" href="/dashboard/calendar?v=day">Open day →</a></header>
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
                {nowMin >= h0 && nowMin <= h1 && <div className="nowl" style={{ left: `calc(var(--pad) + 120px + (100% - 2 * var(--pad) - 120px) * ${((nowMin - h0) / span).toFixed(4)})` }} aria-hidden />}
              </div>
            </div>
          </section>
        )}

        <div className="tiles">
          <section className="panel" aria-label="Attendance">
            <header><span>Attendance</span><span className="note">last 30 days</span></header>
            {outcomes === 0 ? <div className="empty small"><p>Mark who came, and it shows here.</p></div> : (
              <div className="came">
                <div className="split" aria-hidden>
                  {([["var(--teal)", attended.length], ["var(--red)", missed.length], ["#c9c0b6", cancelled.length]] as const).map(([c, n]) => n > 0 && <i key={c} style={{ background: c, flexGrow: n }} />)}
                </div>
                <ul>
                  <li><i className="dot" style={{ background: "var(--teal)" }} />Attended<b>{attended.length}</b></li>
                  <li><i className="dot" style={{ background: "var(--red)" }} />No-show<b>{missed.length}</b></li>
                  <li><i className="dot" style={{ background: "#c9c0b6" }} />Cancelled<b>{cancelled.length}</b></li>
                </ul>
              </div>
            )}
          </section>
          {popular.length > 0 && <Bars title="Most booked" what="last 30 days" data={popular} />}
          {lead && !solo && team.length > 0 && <Bars title={v.providers} what="bookings this week" data={team} />}
        </div>

        {lead && (
          <div className="tiles">
            <section className="panel" aria-label="New enquiries">
              <header><span>New enquiries</span><span className="note">last 24 hours</span></header>
              {enquiries.length === 0 ? <div className="empty small"><p>None yet. New trial bookings and enquiries show here.</p></div> : enquiries.slice(0, 5).map((x, i) => (
                <a className="slot" key={i} href={person(x.contactId)}>
                  <time dateTime={x.at}>{time(x.at)}</time>
                  <div><b>{x.name}</b><p>{x.text}</p></div>
                  <span className={`tag ${x.kind === "Trial" ? "amber" : "teal"}`}>{x.kind}</span>
                </a>
              ))}
              {enquiries.length > 5 && <a className="need-more" href="/dashboard/customers">{enquiries.length - 5} more</a>}
            </section>
            <section className="panel" aria-label="Nothing booked next">
              <header><span>Nothing booked next</span><span className="note">{quiet.length ? `${quiet.length} came in the last 60 days` : ""}</span></header>
              {quiet.length === 0 ? <div className="empty small"><p>No one to chase. People who came lately but have no next {session} show here.</p></div> : quiet.slice(0, 5).map((x) => (
                <a className="slot quiet" key={x.c.id} href={person(x.c.id)}><div><b>{x.c.name}</b></div><span className="note">last came {date(new Date(x.last))}</span></a>
              ))}
              {quiet.length > 5 && <a className="need-more" href="/dashboard/customers">{quiet.length - 5} more</a>}
            </section>
          </div>
        )}
      </div>
    </Shell>
  );
}
