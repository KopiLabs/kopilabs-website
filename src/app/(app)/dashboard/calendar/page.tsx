import { cookies } from "next/headers";
import type { ComponentProps } from "react";
import { TINTS, groupLessons, hourLabel, timeLabel, tintFor, type Lesson } from "@/lib/calendar";
import { readLook } from "@/lib/calendar-look";
import { clock } from "@/lib/clock";
import { addDays, bookingsBetween, closedClashes, closedDaysOf, contactsAndBookings, daysOff, freeTimes, getHub, joinSpans, lessonTimes, midnight, minutesIn, providersOf, reachOf, setupSteps, servicesOf, teachersOf, vocab, waNumber, weeklyAfter, workingHours, ymdIn, type Span } from "@/lib/hub";
import { Flash } from "../Flash";
import { Shell } from "../Shell";
import { CloseForm } from "./CloseForm";
import { keepLessons, reopenDay, setWeekLayout } from "../calendar-actions";
import { cancelBooking, cancelWeekly, editBooking, markBooking, rescheduleBooking } from "../booking-actions";
import { DragLessons } from "./DragLessons";
import { Drawer } from "./Drawer";
import { LessonForm } from "./LessonForm";
import { LiveRefresh } from "./LiveRefresh";
import { NewBooking } from "./NewBooking";
import { Now } from "./Now";
import Confirm from "../Confirm";
import { BusyLink, Submit } from "../../Busy";

export const dynamic = "force-dynamic";
export const metadata = { title: "Calendar · Kopi Labs" };

// Every link inside the calendar: the page isn't loaded from scratch, so the scroll position and the keyboard stay where they are.
const Go = (p: ComponentProps<typeof BusyLink>) => <BusyLink scroll={false} prefetch={false} {...p} />;

type View = "day" | "week" | "month";
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const dow = (ymd: string) => (new Date(`${ymd}T00:00:00Z`).getUTCDay() + 6) % 7; // Mon = 0
const monthStart = (ymd: string) => `${ymd.slice(0, 7)}-01`;
const addMonths = (ymd: string, n: number) => {
  const d = new Date(`${monthStart(ymd)}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};
const validYmd = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ closed?: string; v?: string; d?: string; p?: string; b?: string; m?: string; new?: string; for?: string; at?: string; with?: string; svc?: string; to?: string; drop?: string }> }) {
  const q = await searchParams;
  const hub = await getHub();
  if (!hub.workspace) return null;
  const w = hub.workspace;
  const v = vocab(w);
  const tutor = hub.role === "provider";
  const tz = w.timezone;

  const todayYmd = ymdIn(tz, new Date());
  const ymd = validYmd(q.d) ? q.d! : todayYmd;

  const allProviders = await providersOf(w);
  const teamView = !tutor && allProviders.length > 1;
  const view: View = q.v === "day" || q.v === "month" ? q.v : "week";
  const byPerson = view === "week" && teamView && (await cookies()).get("week_layout")?.value === "person"; // set by the switch above the grid
  const own = allProviders.find((p) => p.user_id === hub.userId)?.id;
  // Who is on screen: ?p= holds one or more ids, with commas. Nobody or everybody picked = all. A tutor only ever sees their own.
  const wanted = new Set(String(q.p ?? "").split(","));
  const chosen = allProviders.filter((p) => wanted.has(p.id)).map((p) => p.id);
  const picked = tutor ? [own ?? "none"] : chosen.length === allProviders.length ? [] : chosen;
  const shows = (id: string | null) => !picked.length || (!!id && picked.includes(id));

  // the days that are on screen
  let first: string, count: number;
  if (view === "day") { first = ymd; count = 1; }
  else if (view !== "month") { first = addDays(ymd, -dow(ymd)); count = 7; }
  else {
    first = addDays(monthStart(ymd), -dow(monthStart(ymd)));
    const last = addDays(addMonths(ymd, 1), -1);
    count = (Math.floor((Date.parse(`${last}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 86400000 / 7) + 1) * 7;
  }
  const days = Array.from({ length: count }, (_, i) => addDays(first, i));
  const rows = await bookingsBetween(w, midnight(first, tz), midnight(addDays(first, count), tz));
  // when the whole business is shut, all day or for some hours: the ones on screen, and everything coming up for the list
  const closedAll = await closedDaysOf(w);
  const look = readLook(w.look);
  const block = (t: typeof TINTS[number]) => (look.blocks === "solid" ? { background: t.so, borderColor: t.so, color: "#fff" } : { background: t.bg, borderColor: t.bd, color: t.tx });
  const closedOn = (d: string) => closedAll.find((c) => c.day === d);
  const shutAllDay = (d: string) => { const c = closedOn(d); return !!c && !c.start_time; };
  const shutHours = (d: string) => { const c = closedOn(d); return c?.start_time && c.end_time ? `${clock(c.start_time)} to ${clock(c.end_time)}` : ""; };
  const canClose = hub.role === "owner" || hub.role === "admin";
  // nobody to book yet: show the owner what is missing, with a way to each
  const empty = allProviders.length === 0;
  const todo = empty && canClose ? (await setupSteps(w)).filter((x) => ["services", "team", "hours"].includes(x.id)) : [];
  const lessons = groupLessons(rows, allProviders).filter((l) => shows(l.providerId));
  const byDay = (d: string) => lessons.filter((l) => ymdIn(tz, new Date(l.start)) === d).sort((a, b) => a.start.localeCompare(b.start));
  const mins = (iso: string) => minutesIn(tz, new Date(iso));
  const lenMin = (l: Lesson) => Math.round((new Date(l.end).getTime() - new Date(l.start).getTime()) / 60000);

  const href = (o: { v?: View; d?: string; p?: string[]; b?: string; new?: boolean; closed?: boolean }) => {
    const sp = new URLSearchParams();
    sp.set("v", o.v ?? view);
    sp.set("d", o.d ?? ymd);
    const p = o.p ?? picked;
    if (p.length && !tutor) sp.set("p", p.join(","));
    if (o.b) sp.set("b", o.b);
    if (o.new) sp.set("new", "1");
    if (o.closed) sp.set("closed", "1");
    return `/dashboard/calendar?${sp}`;
  };
  const prev = view === "month" ? addMonths(ymd, -1) : addDays(ymd, view === "day" ? -1 : -7);
  const nextD = view === "month" ? addMonths(ymd, 1) : addDays(ymd, view === "day" ? 1 : 7);
  const fmtDay = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-SG", { timeZone: "UTC", ...o }).format(new Date(`${d}T00:00:00Z`));
  const label = view === "day" ? fmtDay(ymd, { weekday: "short", day: "numeric", month: "long", year: "numeric" })
    : view === "month" ? fmtDay(ymd, { month: "long", year: "numeric" })
    : `${fmtDay(days[0], { day: "numeric", month: "short" })} – ${fmtDay(days[6], { day: "numeric", month: "short", year: "numeric" })}`;
  // what a lesson is called: the person coming, or for a group class its name and how many places are taken
  const group = (l: Lesson) => l.capacity > 1 || l.students.length > 1;
  const seats = (l: Lesson) => (l.capacity > 1 ? `${l.students.length} of ${l.capacity} places` : clientsLine(l));
  const names = (l: Lesson): [string, string] => (l.students.length === 1 && l.capacity > 1 ? [l.students[0], `${l.title}, ${seats(l)}`] : group(l) ? [l.title, seats(l)] : [l.students[0] || l.title, l.title]);
  const clientsLine = (l: Lesson) => `${l.students.length} ${(l.students.length === 1 ? v.client : v.clients).toLowerCase()}`;

  /* time grid (day and week): 56px an hour (app.css uses the same number), 9 am to 6 pm, longer if there are lessons outside that */
  const PX = 56 / 60;
  const nowMin = minutesIn(tz, new Date());
  let h0 = 9 * 60, h1 = 18 * 60;
  if (days.includes(todayYmd) && nowMin > h1 && nowMin < 22 * 60) h1 = Math.ceil(nowMin / 60) * 60;
  for (const l of lessons) {
    h0 = Math.min(h0, Math.floor(mins(l.start) / 60) * 60);
    h1 = Math.max(h1, Math.min(24 * 60, Math.ceil(mins(l.end) / 60) * 60));
  }
  // when people work: shaded where nobody on screen does, and the grid is long enough to show all of it
  const hoursOf = view === "month" || byPerson ? () => null : await workingHours(w, days[0], days[count - 1]);
  const openFor = (ids: string[], d: string): Span[] | null => {
    const known = ids.map((id) => hoursOf(id, d)).filter((x) => !!x);
    return known.length ? joinSpans(known.flat().map(([s, e]): Span => [s, e])) : null;
  };
  const onScreen = allProviders.filter((p) => shows(p.id)).map((p) => p.id);
  for (const d of days) for (const [s, e] of openFor(onScreen, d) ?? []) {
    h0 = Math.min(h0, Math.floor(s / 60) * 60);
    h1 = Math.max(h1, Math.ceil(e / 60) * 60);
  }
  const asMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  if (view !== "month") for (const c of closedAll) if (c.start_time && c.end_time && days.includes(c.day)) {
    h0 = Math.min(h0, Math.floor(asMin(c.start_time) / 60) * 60);
    h1 = Math.max(h1, Math.ceil(asMin(c.end_time) / 60) * 60);
  }
  // lessons still booked while the business is closed, per closure; "kept" ones were already seen and are fine
  const clashes = (await closedClashes(w, closedAll)).map((x) => ({ ...x, list: groupLessons(x.rows, allProviders) }));
  const unseen = clashes.filter((x) => !x.kept);
  const colH = (h1 - h0) * PX;
  // the striped block over closed hours
  const shutBand = (d: string) => { const c = closedOn(d); return c?.start_time && c.end_time ? <div className="shut-band" style={{ top: (asMin(c.start_time) - h0) * PX, height: (asMin(c.end_time) - asMin(c.start_time)) * PX }}><span className="shut-tag">Closed</span></div> : null; };
  // behind the lessons: time nobody works, and a link on each free half hour that opens New booking with that time.
  // Free times are only looked up 3 weeks ahead (freeTimes), so later weeks have no links.
  const lastBook = addDays(todayYmd, 20);
  const behind = (ids: string[], d: string) => {
    if (shutAllDay(d)) return null;
    if (ids.length === 1 && hoursOf(ids[0], d) === undefined) return <div className="off-band" style={{ top: 0, height: colH }}><span>No hours set</span></div>;
    const open = openFor(ids, d);
    if (!open) return null;
    const shut: Span[] = [];
    let from = h0;
    for (const [s, e] of open) { if (s > from) shut.push([from, s]); from = Math.max(from, e); }
    if (from < h1) shut.push([from, h1]);
    const c = closedOn(d), gone: Span[] = c?.start_time && c.end_time ? [[asMin(c.start_time), asMin(c.end_time)]] : [];
    const halves = d < todayYmd || d > lastBook ? [] : open.flatMap(([s, e]) => {
      const list: number[] = [];
      for (let m = Math.ceil(s / 30) * 30; m + 30 <= e; m += 30) if ((d > todayYmd || m > nowMin) && !gone.some(([a, b]) => m < b && m + 30 > a)) list.push(m);
      return list;
    });
    return (
      <>
        {shut.map(([s, e]) => <div className="off-band" key={s} style={{ top: (s - h0) * PX, height: (e - s) * PX }}>{!open.length && <span>Not working</span>}</div>)}
        {/* a shortcut for the mouse, hidden from the keyboard and screen readers: there would be dozens, and the New booking button does the same job */}
        {halves.map((m) => <Go className="halfhr" key={m} tabIndex={-1} aria-hidden style={{ top: (m - h0) * PX }} href={`${href({ new: true, d })}&at=${m}${ids.length === 1 ? `&with=${ids[0]}` : ""}`} title={`Book ${timeLabel(m)}`}><span>+ {timeLabel(m)}</span></Go>)}
      </>
    );
  };
  const hours = Array.from({ length: (h1 - h0) / 60 }, (_, i) => h0 + i * 60);

  // side-by-side columns for lessons that overlap in one column
  const lanesFor = (list: Lesson[]) => {
    const ends: number[] = [];
    const placed = list.map((l) => {
      const s = mins(l.start), e = s + lenMin(l);
      let k = ends.findIndex((x) => x <= s);
      if (k < 0) { k = ends.length; ends.push(0); }
      ends[k] = e;
      return { l, s, e, k, n: 1 };
    });
    // everyone in an unbroken run of overlapping lessons gets the same width, or a wide one would sit on top of a narrow one
    for (let i = 0; i < placed.length; ) {
      let j = i, end = placed[i].e;
      while (j < placed.length && placed[j].s < end) end = Math.max(end, placed[j++].e);
      const run = placed.slice(i, j), n = Math.max(...run.map((p) => p.k + 1));
      for (const p of run) p.n = n;
      i = j;
    }
    return placed;
  };
  // a lesson can be dragged while it is still to come and nobody in it has been marked
  const canDrag = (l: Lesson) => !!l.providerId && new Date(l.start).getTime() > Date.now() && l.bookings.every((b) => b.status === "confirmed") && !!rows.find((r) => r.id === l.bookings[0].id)?.service_id;
  const sel = q.b ? lessons.find((l) => l.bookings.some((b) => b.id === q.b)) : undefined;
  // the whole lesson can move from the panel while nobody in it has been marked
  const canMove = (l: Lesson) => !!l.providerId && l.bookings.every((b) => b.status === "confirmed") && !!rows.find((r) => r.id === l.bookings[0].id)?.service_id;
  // ?to= is the new time being looked at in the side panel, and ?drop= says it came from dragging; nothing moves until that is confirmed
  const to = sel && canMove(sel) && q.to && !Number.isNaN(Date.parse(q.to)) && Date.parse(q.to) !== Date.parse(sel.start) ? new Date(q.to) : undefined;
  const ghost = (d: string, person?: string) => to && sel && ymdIn(tz, to) === d && (!person || person === sel.providerId) && (
    <div className="spot on kept" style={{ top: (minutesIn(tz, to) - h0) * PX + 1, height: lenMin(sel) * PX - 3 }}>{timeLabel(minutesIn(tz, to))} {names(sel)[0]}</div>
  );
  // what a block leaves out or only shows by its colour or place, for a screen reader. It comes after the visible words, so voice control works too.
  const alsoSay = (l: Lesson, ...more: (string | false)[]) => <span className="vh">, {[...more, `${v.provider.toLowerCase()} ${l.provider?.name ?? "not set"}`, fmtDay(ymdIn(tz, new Date(l.start)), { weekday: "long", day: "numeric", month: "long" }), `${lenMin(l)} minutes`].filter(Boolean).join(", ")}</span>;
  const dayName = (d: string) => { const n = byDay(d).length; return `${fmtDay(d, { weekday: "long", day: "numeric", month: "long" })}${d === todayYmd ? ", today" : ""}${shutAllDay(d) ? ", closed" : ""}, ${n} ${(n === 1 ? v.session : v.sessions).toLowerCase()}`; };
  const ev = (p: ReturnType<typeof lanesFor>[number]) => {
    const t = tintFor(allProviders, p.l.providerId), [main, sub] = names(p.l), len = p.e - p.s, who = p.l.provider?.name ?? "—";
    const at = p.n > 3 ? timeLabel(p.s).replace(/(:00)? .m$/, "") : p.n > 1 ? timeLabel(p.s).replace(/ .m$/, "") : timeLabel(p.s);
    const more = view === "week" && p.n === 1; // in Day view the column already says who it's with
    return (
      <Go className={`ev${p.n > 1 ? " slim" : ""}${to && p.l === sel ? " leaving" : ""}`} key={p.l.key} draggable={false} {...(canDrag(p.l) ? { "data-id": p.l.bookings[0].id, "data-p": p.l.providerId!, "data-go": href({ b: p.l.bookings[0].id }) } : {})} href={href({ b: p.l.bookings[0].id })} title={`${timeLabel(p.s)} · ${main} · ${sub} · ${who}`} aria-current={p.l === sel ? "true" : undefined} data-opens={p.l.bookings[0].id}
        style={{ top: (p.s - h0) * PX + 1, height: len * PX - 3, left: `calc(3px + ${p.k} * (100% - 6px) / ${p.n})`, width: `calc((100% - 6px) / ${p.n} - ${p.n > 1 ? 4 : 0}px)`, ...block(t) }}>
        {/* a lesson under 45 minutes only has room for one line */}
        {len < 45 ? <b>{at} <i>{main}</i></b> : <>
          <b>{at}{more ? <i> {who}</i> : p.n > 1 && p.l.capacity > 1 && <i> {p.l.students.length}/{p.l.capacity}</i>}</b>
          <span>{main}{len < 75 && p.n === 1 ? `, ${sub}` : ""}</span>
          {len >= 75 && <span>{sub}</span>}
        </>}
        {alsoSay(p.l, p.n > 1 && timeLabel(p.s), (len < 45 || (len < 75 && p.n > 1)) && sub)}
      </Go>
    );
  };
  const nowLine = <div className="nowx" style={{ top: (nowMin - h0) * PX }} aria-hidden />;
  const showNow = nowMin >= h0 && nowMin <= h1;

  const lanePeople = allProviders.filter((p) => shows(p.id));
  const others = lessons.filter((l) => !allProviders.some((p) => p.id === l.providerId)); // lessons of people hidden in Settings
  const dayLanes = [...lanePeople.map((p) => ({ id: p.id, name: p.name })), ...(byDay(ymd).some((l) => others.includes(l)) ? [{ id: "", name: "Others" }] : [])];
  const grid = view === "week" ? (
    <div className="wk" style={{ ["--c" as string]: 7 }}>
      <div className="hd corner" />
      {days.map((d, i) => (
        <div className={`hd${d === todayYmd ? " today" : ""}${shutAllDay(d) ? " shut" : ""}`} key={d} title={closedOn(d)?.reason ?? undefined}>{DAYS[i]}<b>{fmtDay(d, { day: "numeric" })}</b>{shutAllDay(d) && <span className="shut-tag">Closed</span>}</div>
      ))}
      <div className="gut" aria-hidden>{hours.map((m) => <div key={m}>{hourLabel(m)}</div>)}</div>
      {days.map((d, i) => (
        <div className={`day${i > 4 ? " we" : ""}${d === todayYmd ? " now" : ""}${shutAllDay(d) ? " shut" : ""}`} style={{ height: colH }} key={d} data-day={d} role="group" aria-label={dayName(d)}>
          {behind(onScreen, d)}
          {shutBand(d)}
          {d === todayYmd && showNow && nowLine}
          {lanesFor(byDay(d)).map(ev)}
          {ghost(d)}
        </div>
      ))}
    </div>
  ) : (
    <div className="wk" style={{ ["--c" as string]: Math.max(1, dayLanes.length) }}>
      <div className="hd corner" />
      {dayLanes.map((p) => <div className="hd" key={p.id}><i className="dot" style={{ background: tintFor(allProviders, p.id).bd }} /><b>{p.name}</b></div>)}
      <div className="gut" aria-hidden>{hours.map((m) => <div key={m}>{hourLabel(m)}</div>)}</div>
      {dayLanes.map((p) => (
        <div className={`day${shutAllDay(ymd) ? " shut" : ""}`} style={{ height: colH }} key={p.id} data-day={ymd} data-p={p.id || "others"} role="group" aria-label={`${p.name}, ${dayName(ymd).replace(/, \d+ \D+$/, "")}`}>
          {p.id && behind([p.id], ymd)}
          {shutBand(ymd)}
          {ymd === todayYmd && showNow && nowLine}
          {lanesFor(byDay(ymd).filter((l) => (p.id ? l.providerId === p.id : others.includes(l)))).map(ev)}
          {ghost(ymd, p.id || "others")}
        </div>
      ))}
    </div>
  );

  // week by person: people down the side, days across. Nothing is drawn to scale, so lessons at the same time never squeeze.
  const isOff = byPerson ? await daysOff(w, days[0], days[6]) : () => false;
  const teamRows = [
    ...lanePeople.map((p) => ({ id: p.id, name: p.name, of: lessons.filter((l) => l.providerId === p.id) })),
    ...(others.length ? [{ id: "", name: "Others", of: others }] : []),
  ];
  const team = byPerson && (
    <div className="tm-g">
      <div className="hd" />
      {days.map((d, i) => <div className={`hd${d === todayYmd ? " today" : ""}`} key={d} title={closedOn(d) ? `Closed ${shutHours(d) || "all day"}` : undefined}>{DAYS[i]}<b>{fmtDay(d, { day: "numeric" })}</b>{closedOn(d) && <span className="shut-tag">{shutHours(d) ? "Part closed" : "Closed"}</span>}</div>)}
      {teamRows.flatMap((r) => {
        const t = tintFor(allProviders, r.id);
        return [
          <div className="tm-p" key={r.id || "others"}><span className="av" style={r.id ? { background: t.bg, color: t.tx } : undefined} aria-hidden>{Array.from(r.name)[0]?.toUpperCase()}</span><b>{r.name}</b></div>,
          ...days.map((d) => {
            const list = r.of.filter((l) => ymdIn(tz, new Date(l.start)) === d).sort((a, b) => a.start.localeCompare(b.start));
            const none = !!r.id && !list.length && isOff(r.id, d) === undefined, off = none || (!!r.id && !list.length && isOff(r.id, d));
            return (
              <div className={`tm-c${off ? " off" : ""}${d === todayYmd ? " now" : ""}`} key={`${r.id}${d}`}>
                {off && <><span className="vh">{r.name}, {fmtDay(d, { weekday: "long" })}: </span>{shutAllDay(d) ? "Closed" : none ? "No hours set" : "Day off"}</>}
                {list.map((l) => {
                  const c = tintFor(allProviders, l.providerId);
                  return (
                    <Go className="tm-e" key={l.key} href={href({ b: l.bookings[0].id })} aria-current={l === sel ? "true" : undefined} data-opens={l.bookings[0].id} style={block(c)}>
                      <b>{timeLabel(mins(l.start))}</b>{names(l).map((x, i) => <span key={i}>{x}</span>)}{!r.id && <span>{l.provider?.name ?? "—"}</span>}{alsoSay(l)}
                    </Go>
                  );
                })}
              </div>
            );
          }),
        ];
      })}
    </div>
  );

  const agenda = (list: string[]) => (
    <section className="panel agenda">
      {list.map((d) => {
        const dl = byDay(d);
        return (
          <div key={d}>
            <h3 className="ag-d">{fmtDay(d, { weekday: "short", day: "numeric", month: "short" })}{d === todayYmd ? " · Today" : ""}{closedOn(d) && ` · Closed${shutHours(d) && ` ${shutHours(d)}`}`}</h3>
            {dl.length ? dl.map((l) => (
              <Go className="ag" key={l.key} href={href({ b: l.bookings[0].id })} data-opens={l.bookings[0].id}>
                <span className="tm">{timeLabel(mins(l.start))}<small>{lenMin(l)} min</small></span>
                <span className="st" style={{ background: tintFor(allProviders, l.providerId).bd }} />
                <span><b>{names(l)[0]}</b><p>{names(l)[1]} · {l.provider?.name ?? "—"}</p>{alsoSay(l)}</span>
              </Go>
            )) : <div className="ag muted">Nothing booked</div>}
          </div>
        );
      })}
    </section>
  );

  const FLASH: Record<string, [string, boolean]> = {
    cancelled: [`Cancelled. Your team will be told.`, true],
    rescheduled: [`Moved. Your team will be told.`, true],
    marked: ["Saved.", true],
    changed: ["Changed. Your team will be told.", true],
    clash: ["Nothing was changed: that overlaps another booking. Choose a shorter length or another time.", false],
    full: ["Nothing was changed: there isn't enough room for everyone there.", false],
    level: ["Nothing was changed: that service isn't for this level.", false],
    beaten: [`Nothing was changed: somebody else changed this ${v.session.toLowerCase()} while you had it open. This is how it is now. Check it, then try again.`, false],
    stale: ["Nothing was changed: somebody else just joined or left. Check who is in it, then try again.", false],
    created: [`Booked. Your team will be told.`, true],
    closed_ok: ["Day closed. Nobody can book it, including the bot.", true],
    closed_part_ok: ["Closed for those hours. Nobody can book them, including the bot.", true],
    reopened: ["Reopened. It can be booked again.", true],
    closed_past: ["Pick today or a later day.", false],
    closed_far: ["That's too far ahead. Pick a day within two years.", false],
    closed_already: ["That day already has closed hours. Reopen it first, then close it again.", false],
    closed_many: ["You have too many closed days ahead. Reopen some first.", false],
    closed_denied: ["Only the owner or an admin can close days.", false],
    closed_soon: ["Closing part of a day isn't switched on yet, so nothing was closed. You can still close the whole day.", false],
    closed_time: ["The end must be after the start.", false],
    closed_failed: ["That didn't work. Try again.", false],
    created_off: [`Booked. This ${v.client.toLowerCase()} isn't on the bot, so they won't get a message. Your team will be told.`, true],
    name: ["Type a name for the booking.", false],
    phone: ["That phone number doesn't look right.", false],
    email: ["That email doesn't look right.", false],
    size: ["Choose a number of people from 1 to 100.", false],
    unavailable: [`That time isn't free, or it's outside working hours. Pick another time.`, false],
    early: ["You can only mark this once it has started.", false],
    denied: ["You aren't allowed to change that booking.", false],
    failed: ["That didn't work. Refresh and try again.", false],
  };
  const warn = /^closed_(?:part_)?warn(\d+)$/.exec(q.m ?? "");
  // repeat_8_2026-12-29: booked weekly for 8 weeks, except the days listed
  const rpt = /^repeat(_off)?_(\d+)((?:_\d{4}-\d{2}-\d{2})*)$/.exec(q.m ?? "");
  const repeated = (): [string, boolean] => {
    const missed = rpt![3].split("_").filter(validYmd), all = Number(rpt![2]);
    return [`Booked ${all - missed.length} of ${all} weeks.${missed.length ? ` Not booked (not free, or outside working hours): ${missed.map((d) => fmtDay(d, { weekday: "short", day: "numeric", month: "short" })).join(", ")}.` : ""}${rpt![1] ? ` This ${v.client.toLowerCase()} isn't on the bot, so they won't get a message.` : ""}`, true];
  };
  const many = /^cancelled_(\d+)_(\d+)$/.exec(q.m ?? ""); // how many of the weekly ones were cancelled
  const flash = rpt ? repeated() : many ? [many[1] === many[2] ? `Cancelled all ${many[1]}. Your team will be told.` : `Cancelled ${many[1]} of ${many[2]}. Look for the others in the calendar.`, many[1] === many[2]] as [string, boolean] : warn
    ? [`${q.m!.startsWith("closed_part") ? "Closed for those hours. Nobody new can book them" : "Day closed. Nobody new can book it"}, but ${warn[1]} ${Number(warn[1]) === 1 ? "booking is" : "bookings are"} already ${q.m!.startsWith("closed_part") ? "in those hours" : "on that day"}. See below.`, true] as [string, boolean]
    : q.m ? FLASH[q.m] : undefined;
  const selRow = sel ? rows.find((r) => r.id === sel.bookings[0].id) : undefined;
  const slots = sel && sel.bookings.length > 1 && !q.drop && selRow?.service_id && selRow.provider_id ? (await freeTimes(selRow.service_id, selRow.provider_id)).filter((t) => Date.parse(t) !== Date.parse(sel.start)) : [];
  const slotLabel = (iso: string) => `${fmtDay(ymdIn(tz, new Date(iso)), { weekday: "short", day: "numeric", month: "short" })} · ${timeLabel(mins(iso))}`;
  // a <select> of free times, with a heading for each day
  const times = (list: string[]) => {
    const byDate = new Map<string, string[]>();
    for (const t of list) { const d = ymdIn(tz, new Date(t)); byDate.set(d, [...(byDate.get(d) ?? []), t]); }
    return [...byDate].map(([d, ts]) => (
      <optgroup key={d} label={fmtDay(d, { weekday: "long", day: "numeric", month: "long" })}>
        {ts.map((t) => <option key={t} value={t}>{slotLabel(t)}</option>)}
      </optgroup>
    ));
  };
  // who booked each place in the open lesson, and how to reach them
  const bookedBy = new Map(rows.filter((r) => sel?.bookings.some((b) => b.id === r.id)).map((r) => [r.id, r.parent]));
  const reach = await reachOf(w, [...new Set([...bookedBy.values()].flatMap((x) => (x ? [x.id] : [])))]);
  const weekly = sel ? await weeklyAfter(w, sel.bookings.filter((b) => b.status === "confirmed").map((b) => b.id)) : new Map<string, { id: string; start: string }[]>();
  // where the open lesson can really start: the next 5 weeks, or around its own day when that is further away
  const asSlot = (iso: string) => { const d = ymdIn(tz, new Date(iso)), min = mins(iso); return { at: iso, day: d, dayLabel: fmtDay(d, { weekday: "short", day: "numeric", month: "short" }), min, label: timeLabel(min) }; };
  const around = sel && ymdIn(tz, to ?? new Date(sel.start)), from = around && around > addDays(todayYmd, 28) ? addDays(around, -7) : todayYmd;
  const could = sel && canMove(sel) && selRow?.service_id && selRow.provider_id
    ? await lessonTimes(sel.bookings.map((b) => b.id), { service: selRow.service_id, provider: selRow.provider_id, minutes: lenMin(sel), places: sel.capacity }, from, addDays(from, 35)).catch(() => null) : null;
  const dropped = !!to && !!q.drop;
  const wantNew = q.new === "1" && !sel && allProviders.length > 0;
  const needsOffers = wantNew || (!!sel && canMove(sel));
  const services = needsOffers ? await servicesOf(w) : [];
  // only offer who can really be booked: people who do the service, and services somebody does
  const teachers = needsOffers && services.length ? await teachersOf(services.map((x) => x.id)) : new Map<string, string[]>();
  const mayBook = tutor ? allProviders.filter((p) => p.id === own) : allProviders;
  const offers = services.map((x) => ({ id: x.id, name: x.name, min: x.duration_min, trial: x.is_trial, holds: x.capacity, by: mayBook.filter((p) => teachers.get(x.id)?.includes(p.id)).map((p) => ({ id: p.id, name: p.name })) }));
  // what the open lesson can be changed to. What it is now is always there, even if it's hidden in Settings.
  const mine = sel && selRow && canMove(sel) ? offers.filter((o) => o.id === selRow.service_id || (!o.trial && o.by.length > 0)) : [];
  if (sel?.providerId && selRow && canMove(sel)) {
    const has = mine.find((o) => o.id === selRow.service_id), me = { id: sel.providerId, name: sel.provider?.name ?? "—" };
    if (!has) mine.unshift({ id: selRow.service_id!, name: sel.title, min: lenMin(sel), trial: sel.trial, holds: sel.capacity, by: [me] });
    else if (!has.by.some((p) => p.id === me.id)) has.by.unshift(me);
  }
  const started = sel ? new Date(sel.start).getTime() <= Date.now() : false;
  // room for one more, up to the 3 weeks ahead that New booking covers
  const canAdd = !!sel && !started && sel.capacity > sel.bookings.length && canMove(sel) && Date.parse(sel.start) < Date.now() + 21 * 864e5;
  const drawer = sel && (
    <>
      <Drawer key={`${sel.key}${q.drop ?? ""}`} opens={sel.bookings[0].id} close={href({})} title={<>{sel.title} {sel.trial && <span className="tag red">Trial</span>}</>}
        head={<>
          <p>{fmtDay(ymdIn(tz, new Date(sel.start)), { weekday: "long", day: "numeric", month: "long" })} · {timeLabel(mins(sel.start))} to {timeLabel(mins(sel.end))} ({lenMin(sel)} min)</p>
          <p>{v.provider}: <b>{sel.provider?.name ?? "—"}</b></p>
          <p>{sel.students.length === 1 ? v.client : v.clients}: <b>{sel.students.slice(0, 5).join(", ")}{sel.students.length > 5 && ` and ${sel.students.length - 5} more`}</b></p>
          {sel.capacity > 1 && <p><b>{seats(sel)}</b> taken</p>}
        </>}>
        {canMove(sel) && (
          <LessonForm key={sel.end} ids={sel.bookings.map((b) => b.id)} asking={dropped} times={could && could.map(asSlot)} offers={mine} names={sel.students} canSet={canClose}
            now={{ ...asSlot(sel.start), service: selRow!.service_id!, provider: sel.providerId!, len: lenMin(sel), places: sel.capacity }} start={asSlot(to ? to.toISOString() : sel.start)}
            words={{ session: v.session.toLowerCase(), provider: v.provider, client: v.client.toLowerCase() }}
            here={`${href({ b: sel.bookings[0].id })}${q.drop ? `&drop=${encodeURIComponent(q.drop)}` : ""}`} back={href({ b: sel.bookings[0].id })} keep={href({})} />
        )}
        {!dropped && sel.bookings.map((b) => {
          const here = href({ b: sel.bookings[0].id });
          const person = bookedBy.get(b.id), phone = person && reach.get(person.id)?.phone;
          const self = !b.by || b.by === b.name; // booked for themselves: one name to edit, not two
          const more = weekly.get(b.id) ?? [], short = (x: { start: string }) => fmtDay(ymdIn(tz, new Date(x.start)), { day: "numeric", month: "short" });
          const hidden = (<><input type="hidden" name="id" value={b.id} /><input type="hidden" name="back" value={here} /></>);
          return (
            <div className="dc" key={b.id} role="group" aria-label={b.name}>
              <div className="dr">
                <div><b>{b.name}</b>{b.by && b.by !== b.name && <p>{v.guardian ?? "Booked by"}: {b.by}</p>}</div>
                {b.status === "attended" && <span className="tag teal">Attended</span>}
                {b.status === "no_show" && <span className="tag red">No-show</span>}
              </div>
              {person && (
                <div className="acts">
                  {phone && <a className="btn sm" href={`tel:${phone.replace(/[^\d+]/g, "")}`}>Call {phone}</a>}
                  {phone && <a className="btn sm" href={`https://wa.me/${waNumber(phone)}`} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp (opens in a new tab)">WhatsApp</a>}
                  <a className="btn sm" href={`/dashboard/customers/${person.id}`}>Open customer</a>
                </div>
              )}
              <details key={`${b.name}${b.by}${phone}${person && reach.get(person.id)?.email}`}>
                <summary>Edit details</summary>
                <form action={editBooking} className="edit">{hidden}
                  <label className="fl">{self ? "Name" : `${v.client}'s name`}<input className="input" name="student" required maxLength={80} autoComplete="off" defaultValue={b.name} /></label>
                  {!self && person && <label className="fl">{v.guardian ? `${v.guardian}'s name` : "Booked by"}<input className="input" name="name" required maxLength={80} autoComplete="off" defaultValue={b.by ?? ""} /></label>}
                  {person && <>
                    <label className="fl">Phone<input className="input" name="phone" type="tel" maxLength={20} autoComplete="off" pattern="[0-9 +\(\)\-]{6,20}" title="A phone number, like 9123 4567" defaultValue={phone ?? ""} /></label>
                    <label className="fl">Email<input className="input" name="email" type="email" maxLength={120} autoComplete="off" defaultValue={reach.get(person.id)?.email} /></label>
                  </>}
                  <p className="note">This also changes their customer page and other {v.sessions.toLowerCase()}.</p>
                  <Submit className="btn sm primary">Save details</Submit>
                </form>
              </details>
              {b.status === "confirmed" ? (
                <>
                  {started && (
                    <div className="acts">
                      <form action={markBooking}>{hidden}<input type="hidden" name="status" value="attended" /><Submit className="btn sm">Mark attended</Submit></form>
                      <form action={markBooking}>{hidden}<input type="hidden" name="status" value="no_show" /><Submit className="btn sm">Mark no-show</Submit></form>
                    </div>
                  )}
                  {sel.bookings.length > 1 && <details>
                    <summary>Move only {b.name}</summary>
                    <form action={rescheduleBooking} className="inl">{hidden}
                      <select className="input" name="when" required defaultValue="" aria-label={`New time for ${b.name}`}>
                        <option value="" disabled>{slots.length ? "Pick a new time…" : "No free times in the next 3 weeks"}</option>
                        {times(slots)}
                      </select>
                      <Submit className="btn sm primary" disabled={!slots.length}>Move</Submit>
                    </form>
                    <p className="note">Your team will be told about the new time.</p>
                  </details>}
                  <Confirm trigger={`Cancel this ${v.session.toLowerCase()}`} title={`Cancel this ${v.session.toLowerCase()}?`}>
                    {more.length > 0 && <p>{b.name} has {more.length} more at this time on later weeks: {more.slice(0, 12).map(short).join(", ")}{more.length > 12 && ` and ${more.length - 12} more, up to ${short(more.at(-1)!)}`}.</p>}
                    <p className="note">This tells your team, and the {v.client.toLowerCase()} if they&apos;re on the bot{more.length > 0 && ", with one message for each"}. It can&apos;t be undone from here.</p>
                    <form action={cancelBooking}>{hidden}<Submit className="btn sm danger">{more.length ? "Cancel only this one" : "Yes, cancel it"}</Submit></form>
                    {more.length > 0 && <form action={cancelWeekly}>{hidden}<input type="hidden" name="ids" value={more.map((x) => x.id).join(",")} /><Submit className="btn sm danger">Cancel this and the {more.length} after it</Submit></form>}
                  </Confirm>
                </>
              ) : (
                <div className="acts">
                  <form action={markBooking}>{hidden}<input type="hidden" name="status" value="confirmed" /><Submit className="btn sm">Undo</Submit></form>
                </div>
              )}
            </div>
          );
        })}
        {!dropped && canAdd && <Go className="btn" href={`${href({ new: true, d: ymdIn(tz, new Date(sel.start)) })}&at=${mins(sel.start)}&with=${sel.providerId}&svc=${selRow!.service_id}`}>+ Add someone to this {v.session.toLowerCase()}</Go>}
      </Drawer>
    </>
  );

  // saved customers to pick from, and who the panel was opened for (row level security limits who can be looked up)
  const people = wantNew ? (await contactsAndBookings(w)).contacts : [];
  const forWho = people.find((c) => c.id === q.for);
  const saved = people.filter((c) => c.kind === "parent").map((c) => ({
    id: c.id, name: c.name, phone: c.phone ?? "", email: c.email ?? "",
    students: people.filter((k) => k.parent_id === c.id && k.kind === "student").map((k) => k.name),
  }));
  // opened from an empty time on the calendar: the day, the minute and (if one person was on screen) who
  const clicked = /^\d{1,4}$/.test(q.at ?? "") && Number(q.at) < 1440 && validYmd(q.d) ? { day: ymd, dayLabel: fmtDay(ymd, { weekday: "short", day: "numeric", month: "short" }), time: timeLabel(Number(q.at)) } : undefined;
  const newCard = wantNew && (
    <Drawer key="new" opens="new" close={href({})} title="New booking">
      <NewBooking key={`${forWho?.id ?? "new"}${q.d}${q.at}${q.svc}`} clicked={clicked} person={q.with} service={q.svc} offers={offers} tutor={tutor} canSet={canClose}
        problems={Object.fromEntries(Object.entries(FLASH).filter(([, [, ok]]) => !ok).map(([k, [text]]) => [k, text]))} people={saved} who={forWho?.id} guardian={v.guardian} client={v.client} session={v.session.toLowerCase()} />
    </Drawer>
  );

  // opened by the "Closed days" button; its messages show in here, next to what was just done
  const wantClosed = q.closed === "1" && !sel && !wantNew;
  const message = flash && <Flash key={Date.now()} text={flash[0]} ok={flash[1]} />;
  const closedCard = wantClosed && (
    <Drawer key="closed" opens="closed" close={href({})} title="Closed days">
      {message}
      <p className="note">When the whole business is shut, like a public holiday or an early closing. Nobody can book those times, including through the bot.</p>
      {closedAll.length > 0 && (
        <ul className="closed-list">
          {closedAll.map((c) => (
            <li key={c.day}>
              <a href={href({ v: "day", d: c.day })}><b>{fmtDay(c.day, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</b></a>
              <span className="note">{shutHours(c.day) || "All day"}{c.reason ? ` · ${c.reason}` : ""}</span>
              {canClose && <form action={reopenDay}><input type="hidden" name="v" value={view} /><input type="hidden" name="p" value={tutor ? "" : picked.join(",")} /><input type="hidden" name="day" value={c.day} /><Submit className="btn sm" aria-label={`Reopen ${fmtDay(c.day, { weekday: "short", day: "numeric", month: "short" })}`}>Reopen</Submit></form>}
            </li>
          ))}
        </ul>
      )}
      {canClose ? (
        <CloseForm key={closedAll.length} view={view} who={picked.join(",")} min={todayYmd} day={ymd >= todayYmd ? ymd : todayYmd} />
      ) : <p className="note">The owner or an admin can close days.</p>}
      {clashes.length > 0 && (
        <section className="clash" aria-label={`${v.sessions} on closed days`}>
          <h3>{unseen.length > 0 && <span className="clash-i" aria-hidden>!</span>}{v.sessions} on closed days</h3>
          <p className="note">{unseen.length > 0 ? `You're closed, but these are still booked. Open one to move or cancel it, or keep them.` : `You chose to keep these. Open one to move or cancel it.`}</p>
          {clashes.map(({ c, keys, kept, list }) => (
            <div className={`clash-d${kept ? " kept" : ""}`} key={c.id}>
              <div className="dr">
                <b>{fmtDay(c.day, { weekday: "short", day: "numeric", month: "short" })}</b>
                {kept ? <span className="tag">Kept</span> : <form action={keepLessons}><input type="hidden" name="keys" value={keys.join(".")} /><Submit className="btn sm">{keys.length === 1 ? "Keep it" : "Keep them"}</Submit></form>}
              </div>
              {list.map((l) => (
                <a key={l.key} href={href({ v: "day", d: ymdIn(tz, new Date(l.start)), p: [], b: l.bookings[0].id })}>
                  <span><b>{timeLabel(mins(l.start))}</b> {l.title}<small>{l.provider?.name ?? "—"} · {clientsLine(l)}</small></span><span aria-hidden>›</span>
                </a>
              ))}
            </div>
          ))}
        </section>
      )}
    </Drawer>
  );

  // a line under the date: how many on screen, and the busiest day
  const counted = days.filter((d) => view !== "month" || d.slice(0, 7) === ymd.slice(0, 7)).map((d) => ({ d, n: byDay(d).length }));
  const booked = counted.reduce((n, x) => n + x.n, 0), top = counted.reduce((a, b) => (b.n > a.n ? b : a));
  const summary = `${booked} ${(booked === 1 ? v.session : v.sessions).toLowerCase()}${view !== "day" && top.n > 1 ? ` · busiest on ${fmtDay(top.d, { weekday: "short", day: "numeric", month: "short" })} (${top.n})` : ""}`;

  return (
    <Shell hub={hub} v={v} active="calendar">
      <div className="top"><h1>Calendar</h1></div>
      <LiveRefresh />
      <Now text={`${label}, ${summary}`} />
      {view !== "month" && !byPerson && <DragLessons px={PX} from={h0} first={days[0]} last={days[count - 1]} />}
      {drawer}
      {newCard}
      {closedCard}
      <div className={`content calm cal-look${look.theme === "plain" ? " plain" : ""}${look.blocks === "soft" ? " soft" : ""}${sel || wantNew || wantClosed ? " with-drawer" : ""}`}>
        {!wantClosed && message}
        {empty && !lessons.length ? (
          <section className="panel">
            <div className="empty">
              <h3>Your calendar is empty</h3>
              <p>{canClose
                ? `Complete these steps to start accepting bookings. Bookings from the bot and your booking page will appear here.`
                : `Nothing can be booked yet. Ask the owner or an admin to add ${v.providers.toLowerCase()} and their hours.`}</p>
            </div>
            {todo.length > 0 && (
              <ul className="setup-list">
                {todo.map((x) => (
                  <li key={x.id}><a className={x.done ? "ok" : undefined} href={`/dashboard/settings?s=${x.id}`}><i aria-hidden>{x.done ? "✓" : ""}</i><span>{x.label}</span><span>{x.done ? "Done" : <span className="btn sm primary">Start</span>}</span></a></li>
                ))}
              </ul>
            )}
          </section>
        ) : (
          <>
            <div className={`cal-band${look.pattern && look.theme !== "plain" ? " tiled" : ""}`}>
              <div className="cal-title"><h2 tabIndex={-1}>{label}</h2><p>{summary}</p></div>
              <div className="cal-step">
                <Go className="btn sm" href={href({ d: prev })} aria-label={`Previous ${view}`}>‹</Go>
                <Go className="btn sm" href={href({ d: todayYmd })}>Today</Go>
                <Go className="btn sm" href={href({ d: nextD })} aria-label={`Next ${view}`}>›</Go>
              </div>
              <div className="pills" role="group" aria-label="View">
                {(["day", "week", "month"] as const).map((x) => (
                  <Go key={x} href={href({ v: x })} aria-current={view === x ? "true" : undefined}>{x[0].toUpperCase() + x.slice(1)}</Go>
                ))}
              </div>
              <span className="tool-add">
                <Go className="btn sm primary" href={href({ closed: true })} aria-expanded={wantClosed} data-opens="closed">{canClose ? "+ " : ""}Closed days{unseen.length > 0 ? <span className="count bad" title={`${v.sessions} are still booked on a closed day`} aria-label={`Attention needed: ${v.sessions.toLowerCase()} are still booked on a closed day`}>!</span> : closedAll.length > 0 && <span className="count" aria-label={`${closedAll.length} coming up`}>{closedAll.length}</span>}</Go>
                <Go className="btn sm primary" href={href({ new: true })} aria-expanded={wantNew} data-opens="new">+ New booking</Go>
              </span>
            </div>
            {view === "day" && closedOn(ymd) && <div className="shut-bar">The business is closed {shutHours(ymd) ? `from ${shutHours(ymd)}` : "on this day"}{closedOn(ymd)?.reason ? ` (${closedOn(ymd)!.reason})` : ""}. Nobody can book {shutHours(ymd) ? "those hours" : "it"}.</div>}
            {!tutor && (
              <div className="tool">
                <div className="pills" role="group" aria-label={`Filter by ${v.provider.toLowerCase()}`}>
                  <Go href={href({ p: [] })} aria-current={!picked.length ? "true" : undefined}>All</Go>
                  {allProviders.map((p, i) => (
                    <Go key={p.id} href={href({ p: picked.includes(p.id) ? picked.filter((x) => x !== p.id) : [...picked, p.id] })} aria-current={picked.includes(p.id) ? "true" : undefined}><i className="dot" style={{ background: TINTS[i % TINTS.length].bd }} />{p.name}</Go>
                  ))}
                </div>
                <span className="sp" />
                {hub.role === "owner" && <a className="btn sm theme-btn" href="/dashboard/settings?s=theme"><i aria-hidden />Theme</a>}
                {view === "week" && teamView && (
                  <form action={setWeekLayout} className="hide-s"><div className="pills" role="group" aria-label="Week layout">
                    <button type="submit" name="layout" value="time" aria-pressed={!byPerson}>By time</button>
                    <button type="submit" name="layout" value="person" aria-pressed={byPerson}>By {v.provider.toLowerCase()}</button>
                  </div></form>
                )}
              </div>
            )}

            {view === "month" ? (
              <section className="panel">
                <div className="mon" aria-hidden>{DAYS.map((d) => <div className="wd" key={d}>{d}</div>)}</div>
                <div className="mon">
                  {days.map((d) => {
                    const dl = byDay(d);
                    const out = d.slice(0, 7) !== ymd.slice(0, 7);
                    return (
                      <Go className={`mc${out ? " out" : ""}${d === todayYmd ? " today" : ""}${shutAllDay(d) ? " shut" : ""}`} key={d} href={href({ v: "day", d })}>
                        <span className="vh">{dayName(d)}. </span><span className="n" aria-hidden>{fmtDay(d, { day: "numeric" })}</span>
                        {closedOn(d) && <span className="shut-tag">Closed{shutHours(d) ? ` ${shutHours(d)}` : closedOn(d)?.reason ? `: ${closedOn(d)!.reason}` : ""}</span>}
                        {dl.slice(0, 3).map((l) => {
                          const t = tintFor(allProviders, l.providerId);
                          return <span className="chp" key={l.key} style={block(t)}>{timeLabel(mins(l.start))} {names(l)[0]}</span>;
                        })}
                        {dl.length > 3 && <span className="more">+{dl.length - 3} more</span>}
                        <span className="dots">{dl.slice(0, 4).map((l) => <i key={l.key} style={{ background: tintFor(allProviders, l.providerId).bd }} />)}</span>
                      </Go>
                    );
                  })}
                </div>
              </section>
            ) : (
              <>
                <section className="panel cal hide-s" tabIndex={0} aria-label={view === "day" ? "Day calendar" : "Week calendar"}>{team || grid}</section>
                <div className="only-s">{agenda(days)}</div>
              </>
            )}
          </>
        )}
      </div>
    </Shell>
  );
}
