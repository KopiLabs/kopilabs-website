// Reports: worked out from the bookings and customers already on file. Owner and admin only.
import { redirect } from "next/navigation";
import { addDays, contactsAndBookings, getHub, midnight, vocab, ymdIn, type ContactBooking } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { Shell } from "../Shell";
import { Bars, Heat, Roll, Trend } from "./charts";

export const dynamic = "force-dynamic";

const PERIODS = [30, 90, 180] as const;
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const q = await searchParams;
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) redirect("/dashboard");
  const w = hub.workspace, v = vocab(w), tz = w.timezone;
  const days = PERIODS.find((d) => String(d) === q.days) ?? 90;
  const supabase = await supabaseServer();
  const [{ contacts, bookings }, priced] = await Promise.all([
    contactsAndBookings(w),
    supabase.from("services").select("name,price_cents").eq("workspace_id", w.id),
  ]);

  const now = Date.now(), today = ymdIn(tz, new Date(now)), from = midnight(addDays(today, -days), tz).getTime(), before = midnight(addDays(today, -2 * days), tz).getTime();
  const at = (b: ContactBooking) => new Date(b.start_at).getTime();
  const price = new Map((priced.data ?? []).map((s) => [s.name as string, Number(s.price_cents) || 0]));
  const worth = (list: ContactBooking[]) => Math.round(list.reduce((sum, b) => sum + (price.get(b.service?.name ?? "") ?? 0), 0) / 100);
  const money = (n: number) => `$${n.toLocaleString("en-SG")}`;
  const kept = (b: ContactBooking) => b.status !== "cancelled" && b.status !== "late_cancelled";

  const stats = (start: number, end: number) => {
    const all = bookings.filter((b) => at(b) >= start && at(b) < end);
    const held = all.filter(kept);
    const attended = all.filter((b) => b.status === "attended"), missed = all.filter((b) => b.status === "no_show"), cancelled = all.filter((b) => !kept(b));
    return {
      held, attended, missed, cancelled,
      turnUp: attended.length + missed.length ? pct(attended.length, attended.length + missed.length) : null,
      newOnes: contacts.filter((c) => c.kind === "parent" && new Date(c.created_at).getTime() >= start && new Date(c.created_at).getTime() < end).length,
    };
  };
  const cur = stats(from, now), prev = stats(before, from);
  // only compare when records go back far enough to cover the whole earlier period
  const comparable = bookings.some((b) => at(b) < before + 7 * 86400000);
  const change = (a: number, b: number, unit: "%" | " pts") => {
    if (!comparable || (unit === "%" && !b)) return null;
    const d = unit === "%" ? Math.round(((a - b) / b) * 100) : a - b;
    return { d, text: d === 0 ? "Same as before" : `${d > 0 ? "▲" : "▼"} ${Math.abs(d)}${unit} on the ${days} days before` };
  };
  const value = worth(cur.attended);
  const tiles = [
    { label: `${v.sessions} booked`, big: String(cur.held.length), sub: change(cur.held.length, prev.held.length, "%") },
    { label: "Turned up", big: cur.turnUp === null ? "–" : `${cur.turnUp}%`, sub: cur.turnUp === null || prev.turnUp === null ? null : change(cur.turnUp, prev.turnUp, " pts") },
    { label: `New ${v.contacts.toLowerCase()}`, big: String(cur.newOnes), sub: change(cur.newOnes, prev.newOnes, "%") },
    value > 0
      ? { label: "Value of attended bookings", big: money(value), sub: change(value, worth(prev.attended), "%") }
      : { label: "Cancelled", big: String(cur.cancelled.length), sub: null },
  ];

  const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-SG", { timeZone: tz, ...opts });
  const short = fmt({ day: "numeric", month: "short" }), wd = fmt({ weekday: "short" }), hourOf = fmt({ hour: "numeric", hourCycle: "h23" });
  const hourName = (h: number) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;
  const dayOf = (b: ContactBooking) => wd.format(new Date(b.start_at)).slice(0, 3), hour = (b: ContactBooking) => Number(hourOf.format(new Date(b.start_at)));

  // whole weeks ending today, so every point covers the same number of days
  const weeks = Math.floor(days / 7);
  const perWeek = Array.from({ length: weeks }, (_, i) => {
    const start = midnight(addDays(today, -(weeks - i) * 7 + 1), tz).getTime(), end = start + 7 * 86400000;
    return { label: short.format(new Date(start)), tip: `Week from ${short.format(new Date(start))}`, value: cur.held.filter((b) => at(b) >= start && at(b) < end).length };
  });

  const slot = new Map<string, number>();
  for (const b of cur.held) slot.set(`${dayOf(b)} ${hour(b)}`, (slot.get(`${dayOf(b)} ${hour(b)}`) ?? 0) + 1);
  const hours = [...new Set(cur.held.map(hour))].sort((a, b) => a - b);
  const span = hours.length ? Array.from({ length: hours[hours.length - 1] - hours[0] + 1 }, (_, i) => hours[0] + i) : [];
  const busiest = [...slot].sort((a, b) => b[1] - a[1])[0]?.[0].split(" ");
  const byDay = DAYS.map((d) => ({ d, n: cur.held.filter((b) => dayOf(b) === d).length })).filter((x) => x.n > 0).sort((a, b) => a.n - b.n);

  const group = (key: (b: ContactBooking) => string, list: ContactBooking[]) => {
    const m = new Map<string, ContactBooking[]>();
    for (const b of list) m.set(key(b), [...(m.get(key(b)) ?? []), b]);
    return [...m];
  };
  const inPeriod = [...cur.held, ...cur.cancelled];
  const staff = group((b) => b.provider?.name ?? "Unassigned", inPeriod).map(([name, list]) => {
    const came = list.filter((b) => b.status === "attended"), no = list.filter((b) => b.status === "no_show").length;
    return { name, taught: list.filter(kept).length, turnUp: came.length + no ? pct(came.length, came.length + no) : null, cancelled: list.filter((b) => !kept(b)).length, value: worth(came) };
  }).sort((a, b) => b.taught - a.taught);
  const services = group((b) => b.service?.name ?? "Other", cur.held).map(([label, list]) => ({ label, value: list.length })).sort((a, b) => b.value - a.value).slice(0, 8);

  // who misses the most: missed or cancelled, grouped by family
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const family = (b: ContactBooking) => b.parent_contact_id ?? byId.get(b.student_contact_id ?? "")?.parent_id ?? b.student_contact_id ?? "";
  const lost = [...cur.missed, ...cur.cancelled];
  const repeat = group(family, lost)
    .map(([id, list]) => ({ c: byId.get(id), missed: list.filter((b) => b.status === "no_show").length, cancelled: list.filter((b) => !kept(b)).length }))
    .filter((x) => x.c && x.missed + x.cancelled > 1)
    .sort((a, b) => b.missed - a.missed || b.cancelled - a.cancelled).slice(0, 5);

  const sessions = v.sessions.toLowerCase(), session = v.session.toLowerCase();
  return (
    <Shell hub={hub} v={v} active="reports">
      <div className="top">
        <h1>Reports</h1>
        <nav className="pills period" aria-label="Period">
          {PERIODS.map((d) => <a key={d} href={`/dashboard/reports?days=${d}`} aria-pressed={d === days}>Last {d} days</a>)}
        </nav>
      </div>
      <div className="content reports" key={days}>
        <section className="kpis" aria-label="Summary">
          {tiles.map((t) => (
            <div className="kpi" key={t.label}>
              <small>{t.label}</small><strong><Roll value={t.big} /></strong>
              <span className={t.sub && t.sub.d !== 0 ? (t.sub.d > 0 ? "up" : "down") : ""}>{t.sub?.text ?? "In this period"}</span>
            </div>
          ))}
        </section>

        {cur.held.length === 0 ? (
          <section className="panel"><div className="empty"><h3>Nothing to report yet</h3><p>Charts appear once there are {sessions} in this period.</p></div></section>
        ) : (
          <>
            <Trend title={`${v.sessions} each week`} what="weekly booking trend" note={`The last ${weeks} weeks`} unit={sessions} data={perWeek} />
            <Heat
              title="Peak booking times"
              what={`all ${v.providers.toLowerCase()} combined, by day and time`}
              note={busiest ? `Busiest: ${busiest[0]} ${hourName(Number(busiest[1]))}${byDay.length > 1 ? ` · Quietest day: ${byDay[0].d}` : ""}` : ""}
              unit={sessions} rows={DAYS} cols={span.map((h) => ({ key: h, label: hourName(h) }))} at={(d, h) => slot.get(`${d} ${h}`) ?? 0}
            />
            <div className="rgrid">
              <section className="panel chart wide">
                <header><span>{v.provider} scorecard <small className="what">(performance by {v.provider.toLowerCase()})</small></span></header>
                <div className="scroll">
                  <table className="tbl score">
                    <thead><tr><th>Name</th><th>{v.sessions}</th><th>Turned up</th><th>Cancelled</th>{value > 0 && <th>Value of attended</th>}</tr></thead>
                    <tbody>{staff.map((s) => (
                      <tr key={s.name}><td><b>{s.name}</b></td><td>{s.taught}</td><td>{s.turnUp === null ? "–" : `${s.turnUp}%`}</td><td>{s.cancelled}</td>{value > 0 && <td>{money(s.value)}</td>}</tr>
                    ))}</tbody>
                  </table>
                </div>
              </section>
              <Bars title="Most popular services" what="ranked by number of bookings" data={services} />
              <section className="panel chart">
                <header><span>Missed and cancelled <small className="what">(no-shows and cancellations)</small></span></header>
                <div className="lost">
                  <p><strong>{cur.missed.length}</strong> no-shows <strong>{cur.cancelled.length}</strong> cancelled{worth(lost) > 0 && <> · about <strong>{money(worth(lost))}</strong> not earned</>}</p>
                  {repeat.length === 0 ? <p className="note">No {session} missed more than once by the same {v.contacts.toLowerCase().replace(/s$/, "")}.</p> : (
                    <>
                      <small>Happens most with</small>
                      <ul>{repeat.map((x) => (
                        <li key={x.c!.id}><a href={`/dashboard/customers/${x.c!.id}`}>{x.c!.name}</a><span>{x.missed} no-show{x.missed === 1 ? "" : "s"}, {x.cancelled} cancelled</span></li>
                      ))}</ul>
                    </>
                  )}
                </div>
              </section>
            </div>
          </>
        )}
      </div>
    </Shell>
  );
}
