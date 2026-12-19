import { cookies } from "next/headers";
import { TINTS, groupLessons, hourLabel, timeLabel, tintFor, type Lesson } from "@/lib/calendar";
import { THEMES, lookVars, readLook } from "@/lib/calendar-look";
import { clock } from "@/lib/clock";
import { addDays, bookingsBetween, closedClashes, closedDaysOf, daysOff, freeTimes, getHub, midnight, minutesIn, providersOf, servicesOf, vocab, ymdIn } from "@/lib/hub";
import { Flash } from "../Flash";
import { Shell } from "../Shell";
import { CloseForm } from "./CloseForm";
import { supabaseServer } from "@/lib/supabase";
import { keepLessons, reopenDay, saveLook, setWeekLayout } from "../calendar-actions";
import { cancelBooking, markBooking, rescheduleBooking, staffBook } from "../booking-actions";

export const dynamic = "force-dynamic";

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

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ closed?: string; look?: string; v?: string; d?: string; p?: string; b?: string; m?: string; new?: string; s?: string; pv?: string }> }) {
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
  const [closedAll, { data: saved }] = await Promise.all([closedDaysOf(w), (await supabaseServer()).from("workspaces").select("look:settings->calendar_look").eq("id", w.id).maybeSingle()]);
  const look = readLook(saved?.look); // how this business wants its calendar to look
  const block = (t: typeof TINTS[number]) => (look.blocks === "solid" ? { background: t.so, borderColor: t.so, color: "#fff" } : { background: t.bg, borderColor: t.bd, color: t.tx });
  const closedOn = (d: string) => closedAll.find((c) => c.day === d);
  const shutAllDay = (d: string) => { const c = closedOn(d); return !!c && !c.start_time; };
  const shutHours = (d: string) => { const c = closedOn(d); return c?.start_time && c.end_time ? `${clock(c.start_time)} to ${clock(c.end_time)}` : ""; };
  const canClose = hub.role === "owner" || hub.role === "admin";
  const lessons = groupLessons(rows, allProviders).filter((l) => shows(l.providerId));
  const byDay = (d: string) => lessons.filter((l) => ymdIn(tz, new Date(l.start)) === d).sort((a, b) => a.start.localeCompare(b.start));
  const mins = (iso: string) => minutesIn(tz, new Date(iso));
  const lenMin = (l: Lesson) => Math.round((new Date(l.end).getTime() - new Date(l.start).getTime()) / 60000);

  const href = (o: { v?: View; d?: string; p?: string[]; b?: string; new?: boolean; closed?: boolean; look?: boolean }) => {
    const sp = new URLSearchParams();
    sp.set("v", o.v ?? view);
    sp.set("d", o.d ?? ymd);
    const p = o.p ?? picked;
    if (p.length && !tutor) sp.set("p", p.join(","));
    if (o.b) sp.set("b", o.b);
    if (o.new) sp.set("new", "1");
    if (o.closed) sp.set("closed", "1");
    if (o.look) sp.set("look", "1");
    return `/dashboard/calendar?${sp}`;
  };
  const prev = view === "month" ? addMonths(ymd, -1) : addDays(ymd, view === "day" ? -1 : -7);
  const nextD = view === "month" ? addMonths(ymd, 1) : addDays(ymd, view === "day" ? 1 : 7);
  const fmtDay = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-SG", { timeZone: "UTC", ...o }).format(new Date(`${d}T00:00:00Z`));
  const label = view === "day" ? fmtDay(ymd, { weekday: "short", day: "numeric", month: "long", year: "numeric" })
    : view === "month" ? fmtDay(ymd, { month: "long", year: "numeric" })
    : `${fmtDay(days[0], { day: "numeric", month: "short" })} – ${fmtDay(days[6], { day: "numeric", month: "short", year: "numeric" })}`;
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
  const ev = (p: ReturnType<typeof lanesFor>[number]) => {
    const t = tintFor(allProviders, p.l.providerId);
    return (
      <a className={`ev${p.n > 2 ? " slim" : ""}`} key={p.l.key} href={href({ b: p.l.bookings[0].id })} title={`${p.l.title} · ${timeLabel(p.s)} · ${p.l.provider?.name ?? ""}`}
        style={{ top: (p.s - h0) * PX + 1, height: (p.e - p.s) * PX - 3, left: `calc(3px + ${p.k} * (100% - 6px) / ${p.n})`, width: `calc((100% - 6px) / ${p.n} - ${p.n > 1 ? 4 : 0}px)`, ...block(t) }}>
        <b>{p.n > 3 ? timeLabel(p.s).replace(/(:00)? .m$/, "") : p.n > 1 ? timeLabel(p.s).replace(/ .m$/, "") : timeLabel(p.s)}</b>
        <span>{p.l.provider?.name ?? "—"}{p.n > 1 ? "" : `, ${p.l.title}`}</span>
        {p.e - p.s >= 75 && <span>{clientsLine(p.l)}</span>}
      </a>
    );
  };
  const nowLine = <div className="nowx" style={{ top: (nowMin - h0) * PX }} aria-label="Now" />;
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
      <div className="gut">{hours.map((m) => <div key={m}>{hourLabel(m)}</div>)}</div>
      {days.map((d, i) => (
        <div className={`day${i > 4 ? " we" : ""}${d === todayYmd ? " now" : ""}${shutAllDay(d) ? " shut" : ""}`} style={{ height: colH }} key={d}>
          {shutBand(d)}
          {d === todayYmd && showNow && nowLine}
          {lanesFor(byDay(d)).map(ev)}
        </div>
      ))}
    </div>
  ) : (
    <div className="wk" style={{ ["--c" as string]: Math.max(1, dayLanes.length) }}>
      <div className="hd corner" />
      {dayLanes.map((p) => <div className="hd" key={p.id}><i className="dot" style={{ background: tintFor(allProviders, p.id).bd }} /><b>{p.name}</b></div>)}
      <div className="gut">{hours.map((m) => <div key={m}>{hourLabel(m)}</div>)}</div>
      {dayLanes.map((p) => (
        <div className={`day${shutAllDay(ymd) ? " shut" : ""}`} style={{ height: colH }} key={p.id}>
          {shutBand(ymd)}
          {ymd === todayYmd && showNow && nowLine}
          {lanesFor(byDay(ymd).filter((l) => (p.id ? l.providerId === p.id : others.includes(l)))).map(ev)}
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
            const off = !!r.id && !list.length && isOff(r.id, d);
            return (
              <div className={`tm-c${off ? " off" : ""}${d === todayYmd ? " now" : ""}`} key={`${r.id}${d}`}>
                {off && (shutAllDay(d) ? "Closed" : "Day off")}
                {list.map((l) => {
                  const c = tintFor(allProviders, l.providerId);
                  return (
                    <a className="tm-e" key={l.key} href={href({ b: l.bookings[0].id })} style={block(c)}>
                      <b>{timeLabel(mins(l.start))}</b><span>{l.title}</span>{!r.id && <span>{l.provider?.name ?? "—"}</span>}{l.students.length > 1 && <span>{clientsLine(l)}</span>}
                    </a>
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
            <div className="ag-d">{fmtDay(d, { weekday: "short", day: "numeric", month: "short" })}{d === todayYmd ? " · Today" : ""}{closedOn(d) && ` · Closed${shutHours(d) && ` ${shutHours(d)}`}`}</div>
            {dl.length ? dl.map((l) => (
              <a className="ag" key={l.key} href={href({ b: l.bookings[0].id })}>
                <span className="tm">{timeLabel(mins(l.start))}<small>{lenMin(l)} min</small></span>
                <span className="st" style={{ background: tintFor(allProviders, l.providerId).bd }} />
                <span><b>{l.title}</b><p>{l.provider?.name ?? "—"} · {clientsLine(l)}</p></span>
              </a>
            )) : <div className="ag muted">Nothing booked</div>}
          </div>
        );
      })}
    </section>
  );

  const sel = q.b ? lessons.find((l) => l.bookings.some((b) => b.id === q.b)) : undefined;
  const FLASH: Record<string, [string, boolean]> = {
    cancelled: [`Cancelled. Your team will be told.`, true],
    rescheduled: [`Moved. Your team will be told.`, true],
    marked: ["Saved.", true],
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
    look_denied: ["Only the owner can change how the calendar looks.", false],
    created_off: [`Booked. This ${v.client.toLowerCase()} isn't on the bot, so they won't get a message. Your team will be told.`, true],
    name: ["Type a name for the booking.", false],
    phone: ["That phone number doesn't look right.", false],
    email: ["That email doesn't look right.", false],
    unavailable: [`That time isn't free, or it's outside working hours. Pick another time.`, false],
    early: ["You can only mark this once it has started.", false],
    denied: ["You aren't allowed to change that booking.", false],
    failed: ["That didn't work. Refresh and try again.", false],
  };
  const warn = /^closed_(?:part_)?warn(\d+)$/.exec(q.m ?? "");
  const flash = warn
    ? [`${q.m!.startsWith("closed_part") ? "Closed for those hours. Nobody new can book them" : "Day closed. Nobody new can book it"}, but ${warn[1]} ${Number(warn[1]) === 1 ? "booking is" : "bookings are"} already ${q.m!.startsWith("closed_part") ? "in those hours" : "on that day"}. See below.`, true] as [string, boolean]
    : q.m ? FLASH[q.m] : undefined;
  const selRow = sel ? rows.find((r) => r.id === sel.bookings[0].id) : undefined;
  const slots = sel && selRow?.service_id && selRow.provider_id ? await freeTimes(selRow.service_id, selRow.provider_id) : [];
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
  const started = sel ? new Date(sel.start).getTime() <= Date.now() : false;
  const drawer = sel && (
    <>
      <aside className="drawer" role="dialog" aria-label={`${v.session} details`}>
        <div className="dh">
          <div>
            <h2>{sel.title} {sel.trial && <span className="tag red">Trial</span>}</h2>
            <p>{fmtDay(ymdIn(tz, new Date(sel.start)), { weekday: "long", day: "numeric", month: "long" })} · {timeLabel(mins(sel.start))} to {timeLabel(mins(sel.end))} ({lenMin(sel)} min)</p>
            <p>{v.provider}: <b>{sel.provider?.name ?? "—"}</b></p>
          </div>
          <a className="btn sm ghost" href={href({})}>Close</a>
        </div>
        {sel.bookings.map((b) => {
          const here = href({ b: sel.bookings[0].id });
          const hidden = (<><input type="hidden" name="id" value={b.id} /><input type="hidden" name="back" value={here} /></>);
          return (
            <div className="dc" key={b.id}>
              <div className="dr">
                <div><b>{b.name}</b>{b.by && b.by !== b.name && <p>{v.guardian ?? "Booked by"}: {b.by}</p>}</div>
                {b.status === "attended" && <span className="tag teal">Attended</span>}
                {b.status === "no_show" && <span className="tag red">No-show</span>}
              </div>
              {b.status === "confirmed" ? (
                <>
                  {started && (
                    <div className="acts">
                      <form action={markBooking}>{hidden}<input type="hidden" name="status" value="attended" /><button className="btn sm" type="submit">Mark attended</button></form>
                      <form action={markBooking}>{hidden}<input type="hidden" name="status" value="no_show" /><button className="btn sm" type="submit">Mark no-show</button></form>
                    </div>
                  )}
                  <details>
                    <summary>Reschedule</summary>
                    <form action={rescheduleBooking} className="inl">{hidden}
                      <select className="input" name="when" required defaultValue="">
                        <option value="" disabled>{slots.length ? "Pick a new time…" : "No free times in the next 3 weeks"}</option>
                        {times(slots)}
                      </select>
                      <button className="btn sm primary" type="submit" disabled={!slots.length}>Move</button>
                    </form>
                    <p className="note">Your team will be told about the new time.</p>
                  </details>
                  <details>
                    <summary className="danger">Cancel this {v.session.toLowerCase()}</summary>
                    <p className="note">This tells your team, and the {v.client.toLowerCase()} if they&apos;re on the bot. It can&apos;t be undone from here.</p>
                    <form action={cancelBooking}>{hidden}<button className="btn sm danger" type="submit">Yes, cancel it</button></form>
                  </details>
                </>
              ) : (
                <div className="acts">
                  <form action={markBooking}>{hidden}<input type="hidden" name="status" value="confirmed" /><button className="btn sm" type="submit">Undo</button></form>
                </div>
              )}
            </div>
          );
        })}
      </aside>
    </>
  );

  const wantNew = q.new === "1" && !sel && allProviders.length > 0;
  const services = wantNew ? await servicesOf(w) : [];
  const chosenService = services.find((x) => x.id === q.s);
  const newProvider = allProviders.find((p) => p.id === (tutor ? own : q.pv));
  const newSlots = wantNew && chosenService && newProvider ? await freeTimes(chosenService.id, newProvider.id) : [];
  const here = href({ new: true }) + (chosenService ? `&s=${chosenService.id}` : "") + (newProvider && !tutor ? `&pv=${newProvider.id}` : "");
  const newCard = wantNew && (
    <aside className="drawer" role="dialog" aria-label={`New ${v.session.toLowerCase()}`}>
      <div className="dh"><h2>New booking</h2><a className="btn sm ghost" href={href({})}>Close</a></div>
      <form method="get" action="/dashboard/calendar" className="dc">
        <input type="hidden" name="new" value="1" /><input type="hidden" name="v" value={view} /><input type="hidden" name="d" value={ymd} />{!tutor && picked.length > 0 && <input type="hidden" name="p" value={picked.join(",")} />}
        <label className="fl">What for?
          <select className="input" name="s" required defaultValue={chosenService?.id ?? ""}>
            <option value="" disabled>Pick one…</option>
            {services.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.duration_min} min)</option>)}
          </select>
        </label>
        {!tutor && (
          <label className="fl">With who?
            <select className="input" name="pv" required defaultValue={newProvider?.id ?? ""}>
              <option value="" disabled>Pick one…</option>
              {allProviders.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
        <button className="btn sm" type="submit">{chosenService && newProvider ? "Refresh times" : "Show free times"}</button>
      </form>
      {chosenService && newProvider && (
        <form action={staffBook} className="dc">
          <input type="hidden" name="service" value={chosenService.id} /><input type="hidden" name="provider" value={newProvider.id} /><input type="hidden" name="back" value={here} />
          <label className="fl">When?
            <select className="input" name="when" required defaultValue="">
              <option value="" disabled>{newSlots.length ? "Pick a time…" : "No free times in the next 3 weeks"}</option>
              {times(newSlots)}
            </select>
          </label>
          {!newSlots.length && <p className="note">Check that {newProvider.name} does {chosenService.name} and has working hours{tutor ? "" : <>, in <a href="/dashboard/settings?s=team">Settings</a></>}.</p>}
          <label className="fl">{v.guardian ? `${v.guardian}'s name` : `${v.client}'s name`}
            <input className="input" name="name" maxLength={80} required />
          </label>
          {v.guardian && <label className="fl">{v.client}&apos;s name <span className="note">(leave blank if it&apos;s the same person)</span><input className="input" name="student" maxLength={80} /></label>}
          <label className="fl">Phone <span className="note">(so we can find them again)</span><input className="input" name="phone" inputMode="tel" maxLength={20} pattern="(\D*\d){8,15}\D*" title="A phone number with 8 to 15 digits" /></label>
          <label className="fl">Email <span className="note">(optional)</span><input className="input" name="email" type="email" maxLength={120} pattern="[^@\s]+@[^@\s]+\.[^@\s]+" title="An email like name@example.com" /></label>
          <p className="note">If this {v.client.toLowerCase()} is already on the bot, they get a message. If not, your team is told and nobody can message them.</p>
          <button className="btn primary" type="submit" disabled={!newSlots.length}>Book it</button>
        </form>
      )}
    </aside>
  );

  // opened by the "Closed days" button; its messages show in here, next to what was just done
  const wantClosed = q.closed === "1" && !sel && !wantNew;
  const wantLook = q.look === "1" && !sel && !wantNew && !wantClosed && hub.role === "owner";
  const message = flash && <Flash key={Date.now()} text={flash[0]} ok={flash[1]} />;
  const closedCard = wantClosed && (
    <aside className="drawer" role="dialog" aria-label="Closed days">
      <div className="dh"><h2>Closed days</h2><a className="btn sm ghost" href={href({})}>Close</a></div>
      {message}
      <p className="note">When the whole business is shut, like a public holiday or an early closing. Nobody can book those times, including through the bot.</p>
      {closedAll.length > 0 && (
        <ul className="closed-list">
          {closedAll.map((c) => (
            <li key={c.day}>
              <a href={href({ v: "day", d: c.day })}><b>{fmtDay(c.day, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</b></a>
              <span className="note">{shutHours(c.day) || "All day"}{c.reason ? ` · ${c.reason}` : ""}</span>
              {canClose && <form action={reopenDay}><input type="hidden" name="v" value={view} /><input type="hidden" name="day" value={c.day} /><button className="btn sm" type="submit">Reopen</button></form>}
            </li>
          ))}
        </ul>
      )}
      {canClose ? (
        <CloseForm key={closedAll.length} view={view} min={todayYmd} day={ymd >= todayYmd ? ymd : todayYmd} />
      ) : <p className="note">The owner or an admin can close days.</p>}
      {clashes.length > 0 && (
        <section className="clash" aria-label={`${v.sessions} on closed days`}>
          <h3>{unseen.length > 0 && <span className="clash-i" aria-hidden>!</span>}{v.sessions} on closed days</h3>
          <p className="note">{unseen.length > 0 ? `You're closed, but these are still booked. Open one to move or cancel it, or keep them.` : `You chose to keep these. Open one to move or cancel it.`}</p>
          {clashes.map(({ c, keys, kept, list }) => (
            <div className={`clash-d${kept ? " kept" : ""}`} key={c.id}>
              <div className="dr">
                <b>{fmtDay(c.day, { weekday: "short", day: "numeric", month: "short" })}</b>
                {kept ? <span className="tag">Kept</span> : <form action={keepLessons}><input type="hidden" name="keys" value={keys.join(".")} /><button className="btn sm" type="submit">{keys.length === 1 ? "Keep it" : "Keep them"}</button></form>}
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
    </aside>
  );

  const lookCard = wantLook && (
    <aside className="drawer look-card" role="dialog" aria-label="Calendar theme">
      <div className="dh"><h2>Calendar theme</h2><a className="btn sm ghost" href={href({})}>Close</a></div>
      {message}
      <p className="note">Pick one and the calendar changes straight away. Everyone in your business sees it.</p>
      <form action={saveLook} className="looks" role="group" aria-label="Theme">
        <input type="hidden" name="v" value={view} />
        {(Object.keys(THEMES) as (keyof typeof THEMES)[]).map((id) => (
          <button type="submit" name="theme" value={id} key={id} aria-pressed={look.theme === id} style={lookVars({ theme: id, color: look.color })}>
            <span className="look-pic" aria-hidden><i className={look.pattern && id !== "plain" ? "tiled" : undefined} /><span>{TINTS.slice(0, 3).map((t) => <em key={t.bd} style={block(t)} />)}</span></span>{THEMES[id].name}
          </button>
        ))}
      </form>
      <form action={saveLook} className="dc own" key={look.color}>
        <input type="hidden" name="v" value={view} /><input type="hidden" name="theme" value="own" />
        <label className="fl">Your own colour<span className="note">Like your logo or shopfront</span></label>
        <input type="color" name="color" defaultValue={look.color} aria-label="Your own colour" />
        <button className="btn sm" type="submit" aria-pressed={look.theme === "own"}>{look.theme === "own" ? "Update" : "Use it"}</button>
      </form>
      <form action={saveLook} className="look-row" role="group" aria-label={`${v.session} blocks`}>
        <input type="hidden" name="v" value={view} /><b>{v.session} blocks</b>
        <span className="pills"><button type="submit" name="blocks" value="soft" aria-pressed={look.blocks === "soft"}>Soft</button><button type="submit" name="blocks" value="solid" aria-pressed={look.blocks === "solid"}>Bold</button></span>
      </form>
      <form action={saveLook} className="look-row" role="group" aria-label="Tile pattern">
        <input type="hidden" name="v" value={view} /><b>Tile pattern</b>
        <span className="pills"><button type="submit" name="pattern" value="on" aria-pressed={look.pattern}>On</button><button type="submit" name="pattern" value="off" aria-pressed={!look.pattern}>Off</button></span>
      </form>
    </aside>
  );

  // a line under the date: how many on screen, and the busiest day
  const counted = days.filter((d) => view !== "month" || d.slice(0, 7) === ymd.slice(0, 7)).map((d) => ({ d, n: byDay(d).length }));
  const booked = counted.reduce((n, x) => n + x.n, 0), top = counted.reduce((a, b) => (b.n > a.n ? b : a));
  const summary = `${booked} ${(booked === 1 ? v.session : v.sessions).toLowerCase()}${view !== "day" && top.n > 1 ? ` · busiest on ${fmtDay(top.d, { weekday: "short", day: "numeric", month: "short" })} (${top.n})` : ""}`;

  return (
    <Shell hub={hub} v={v} active="calendar">
      <div className="top"><h1>Calendar</h1></div>
      {drawer}
      {newCard}
      {closedCard}
      {lookCard}
      <div style={lookVars(look)} className={`content calm cal-look${look.theme === "plain" ? " plain" : ""}${look.blocks === "soft" ? " soft" : ""}${sel || wantNew || wantClosed || wantLook ? " with-drawer" : ""}`}>
        {!wantClosed && !wantLook && message}
        {allProviders.length === 0 && !lessons.length ? (
          <section className="panel">
            <div className="empty">
              <h3>Your calendar is empty</h3>
              <p>Add {v.providers.toLowerCase()}, their hours and your services. Bookings from the bot and your booking page will appear here.</p>
            </div>
          </section>
        ) : (
          <>
            <div className={`cal-band${look.pattern && look.theme !== "plain" ? " tiled" : ""}`}>
              <div className="cal-title"><h2>{label}</h2><p>{summary}</p></div>
              <div className="cal-step">
                <a className="btn sm" href={href({ d: prev })} aria-label="Previous">‹</a>
                <a className="btn sm" href={href({ d: todayYmd })}>Today</a>
                <a className="btn sm" href={href({ d: nextD })} aria-label="Next">›</a>
              </div>
              <div className="pills" role="group" aria-label="View">
                {(["day", "week", "month"] as const).map((x) => (
                  <a key={x} href={href({ v: x })} aria-pressed={view === x}>{x[0].toUpperCase() + x.slice(1)}</a>
                ))}
              </div>
              <span className="tool-add">
                <a className="btn sm primary" href={href({ closed: true })} aria-expanded={wantClosed}>{canClose ? "+ " : ""}Closed days{unseen.length > 0 ? <span className="count bad" title={`${v.sessions} are still booked on a closed day`} aria-label={`Needs a look: ${v.sessions.toLowerCase()} are still booked on a closed day`}>!</span> : closedAll.length > 0 && <span className="count" aria-label={`${closedAll.length} coming up`}>{closedAll.length}</span>}</a>
                <a className="btn sm primary" href={href({ new: true })}>+ New booking</a>
              </span>
            </div>
            {view === "day" && closedOn(ymd) && <div className="shut-bar">The business is closed {shutHours(ymd) ? `from ${shutHours(ymd)}` : "on this day"}{closedOn(ymd)?.reason ? ` (${closedOn(ymd)!.reason})` : ""}. Nobody can book {shutHours(ymd) ? "those hours" : "it"}.</div>}
            {!tutor && (
              <div className="tool">
                <div className="pills" role="group" aria-label={`Filter by ${v.provider.toLowerCase()}`}>
                  <a href={href({ p: [] })} aria-pressed={!picked.length}>All</a>
                  {allProviders.map((p, i) => (
                    <a key={p.id} href={href({ p: picked.includes(p.id) ? picked.filter((x) => x !== p.id) : [...picked, p.id] })} aria-pressed={picked.includes(p.id)}><i className="dot" style={{ background: TINTS[i % TINTS.length].bd }} />{p.name}</a>
                  ))}
                </div>
                <span className="sp" />
                {hub.role === "owner" && <a className="btn sm theme-btn" href={href({ look: !wantLook })} aria-expanded={wantLook}><i aria-hidden />Theme</a>}
                {view === "week" && teamView && (
                  <form action={setWeekLayout} className="pills hide-s" role="group" aria-label="Week layout">
                    <button type="submit" name="layout" value="time" aria-pressed={!byPerson}>By time</button>
                    <button type="submit" name="layout" value="person" aria-pressed={byPerson}>By {v.provider.toLowerCase()}</button>
                  </form>
                )}
              </div>
            )}

            {view === "month" ? (
              <section className="panel">
                <div className="mon">{DAYS.map((d) => <div className="wd" key={d}>{d}</div>)}</div>
                <div className="mon">
                  {days.map((d) => {
                    const dl = byDay(d);
                    const out = d.slice(0, 7) !== ymd.slice(0, 7);
                    return (
                      <a className={`mc${out ? " out" : ""}${d === todayYmd ? " today" : ""}${shutAllDay(d) ? " shut" : ""}`} key={d} href={href({ v: "day", d })}
                        aria-label={`${fmtDay(d, { weekday: "short", day: "numeric", month: "short" })}, ${dl.length} ${(dl.length === 1 ? v.session : v.sessions).toLowerCase()}`}>
                        <span className="n">{fmtDay(d, { day: "numeric" })}</span>
                        {closedOn(d) && <span className="shut-tag">Closed{shutHours(d) ? ` ${shutHours(d)}` : closedOn(d)?.reason ? `: ${closedOn(d)!.reason}` : ""}</span>}
                        {dl.slice(0, 3).map((l) => {
                          const t = tintFor(allProviders, l.providerId);
                          return <span className="chp" key={l.key} style={block(t)}>{timeLabel(mins(l.start))} {l.title}</span>;
                        })}
                        {dl.length > 3 && <span className="more">+{dl.length - 3} more</span>}
                        <span className="dots">{dl.slice(0, 4).map((l) => <i key={l.key} style={{ background: tintFor(allProviders, l.providerId).bd }} />)}</span>
                      </a>
                    );
                  })}
                </div>
              </section>
            ) : (
              <>
                <section className="panel cal hide-s">{team || grid}</section>
                <div className="only-s">{agenda(days)}</div>
              </>
            )}
          </>
        )}
      </div>
    </Shell>
  );
}
