import type { ReactNode } from "react";
import {
  addDays, bookingsBetween, closedClashes, closedDaysOf, dayRange, followUpsDue, getHub, midnight, minutesIn, newEnquiries, providersOf, vocab,
  waitingFor, weekDays, ymdIn, type BookingRow, type Enquiry, type Waiting,
} from "@/lib/hub";
import { groupLessons, tintFor, type Lesson } from "@/lib/calendar";
import { clock } from "@/lib/clock";
import { createBusiness } from "../actions";
import { markBooking } from "./booking-actions";
import { setFollowUpDone } from "./contact-actions";
import { INDUSTRIES } from "@/lib/industries";
import { Logo } from "../Logo";
import { Flash } from "./Flash";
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

// Today: what needs doing first, then the day's lessons. Owners, admins and front desk see the business; staff see their own.
export default async function Today({ searchParams }: { searchParams: Promise<{ e?: string; m?: string }> }) {
  const { e, m } = await searchParams;
  const hub = await getHub();
  if (!hub.workspace) return <SetupForm error={e} />;

  const w = hub.workspace, tz = w.timezone;
  const v = vocab(w);
  const solo = w.type === "solo";
  const tutor = hub.role === "provider";
  const lead = !tutor; // owners, admins, front desk and solo owners look after everyone; a tutor only sees their own lessons
  const session = v.session.toLowerCase(), sessions = v.sessions.toLowerCase();

  const now = new Date();
  const day = dayRange(tz, now);
  const todayYmd = ymdIn(tz, now), tomorrowYmd = addDays(todayYmd, 1);
  const week = weekDays(tz, now);
  // a week back for attendance not marked yet, to the end of tomorrow (or of this week, for a tutor's own week)
  const tomorrowEnd = midnight(addDays(todayYmd, 2), tz);
  const to = tutor && week[6].end > tomorrowEnd ? week[6].end : tomorrowEnd;
  const [providers, allRows, closed, followUps, waiting, enquiries] = await Promise.all([
    providersOf(w),
    bookingsBetween(w, midnight(addDays(todayYmd, -7), tz), to),
    closedDaysOf(w),
    followUpsDue(w, day.end, tutor ? hub.userId : undefined),
    lead ? waitingFor(w) : Promise.resolve([] as Waiting[]),
    lead ? newEnquiries(w) : Promise.resolve([] as Enquiry[]),
  ]);
  const clashes = lead ? (await closedClashes(w, closed)).filter((x) => !x.kept) : [];

  const rows = allRows.filter((b) => (b.status as string) !== "late_cancelled");
  const within = (from: Date, until: Date) => groupLessons(rows.filter((b: BookingRow) => new Date(b.start_at) >= from && new Date(b.start_at) < until), providers);
  const lessons = within(day.start, day.end);
  const tomorrow = within(day.end, tomorrowEnd);
  const ended = (l: Lesson) => new Date(l.end) <= now;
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

            {enquiries.length > 0 && (
              <section className="panel" aria-label="New enquiries">
                <header><span>New enquiries</span><span className="note">last 24 hours</span></header>
                {enquiries.slice(0, 6).map((x, i) => (
                  <a className="slot" key={i} href={person(x.contactId)}>
                    <time dateTime={x.at}>{time(x.at)}</time>
                    <div><b>{x.name}</b><p>{x.text}</p></div>
                    <span className={`tag ${x.kind === "Trial" ? "amber" : "teal"}`}>{x.kind}</span>
                  </a>
                ))}
                {enquiries.length > 6 && <a className="need-more" href="/dashboard/customers">{enquiries.length - 6} more</a>}
              </section>
            )}
          </div>

          <div className="col">
            <section className="panel" aria-label={`${v.sessions} today`}>
              <header><span>{lead && !solo ? `Today's ${sessions}` : `Your ${sessions} today`}</span><a className="btn sm ghost" href="/dashboard/calendar">Calendar →</a></header>
              {closedToday && <div className="day-foot">You&apos;re {shut(closedToday)} today{closedToday.reason ? ` · ${closedToday.reason}` : ""}</div>}
              {lessons.length === 0 ? (
                <div className="empty small"><h3>No {sessions} today</h3>{w.slug && lead && <p>Your booking page: <a href={`/${w.slug}`}>/{w.slug}</a></p>}</div>
              ) : lessons.map((l) => (
                <a className={`slot${ended(l) ? " past" : new Date(l.start) <= now ? " now" : ""}`} key={l.key} href={open(l)}>
                  <time dateTime={l.start}>{time(l.start)}</time>
                  <div>
                    <b>{l.title}</b>
                    <p>{!tutor && !solo && l.provider && <><i className="dot" style={{ background: tintFor(providers, l.providerId).bd }} /> {l.provider.name} · </>}{l.students.length > 2 ? pl(l.students.length, v.client.toLowerCase(), v.clients.toLowerCase()) : l.students.join(", ")}</p>
                  </div>
                  {tag(l)}
                </a>
              ))}
              <div className="day-foot">Tomorrow: {tomorrowText}</div>
            </section>

            {tutor && (
              <section className="panel">
                <header><span>Your week</span></header>
                <div className="rows">
                  {week.map((d) => {
                    const n = within(d.start, d.end).length;
                    const [name, ...rest] = date(d.start).replace(",", "").split(" ");
                    return (
                      <div className="row week" key={d.ymd}>
                        <span className="note">{name}</span><span>{rest.join(" ")}</span>
                        <span className="meta">{n ? pl(n, session, sessions) : "Free"}</span>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
            {solo && lead && (
              <section className="panel">
                <header><span>Match requests</span><span className="note">Soon</span></header>
                <div className="empty small"><p>Kopi Labs will send you new customers who need what you offer.</p></div>
              </section>
            )}
          </div>
        </div>
      </div>
    </Shell>
  );
}
