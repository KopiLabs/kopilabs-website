// Who changed what, and when. Owner and admin only. The database records which fields changed, never their values.
import { redirect } from "next/navigation";
import { addDays, getHub, midnight, setupSteps, teamOf, vocab, ymdIn } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { SettingsFrame } from "../frame";
import { Head } from "../head";
import { Menu } from "./Menu";

export const dynamic = "force-dynamic";

const PER_PAGE = 50;
const GROUPS = {
  all: ["Everything", null],
  people: ["Customers", ["contacts", "leads"]],
  bookings: ["Bookings", ["bookings"]],
  setup: ["Settings and team", ["availability_exceptions", "availability_rules", "channels", "closed_days", "custom_fields", "faq", "members", "provider_services", "providers", "services", "team_invites", "tutor_profiles", "workspaces"]],
} as const;
const WHAT: Record<string, string> = {
  availability_exceptions: "a day off", availability_rules: "working hours", bookings: "a booking", channels: "the chat bot",
  closed_days: "a closed day", contacts: "a customer record", custom_fields: "a customer field", faq: "an FAQ", leads: "an enquiry",
  members: "a team member", provider_services: "who offers a service", providers: "a staff profile", services: "a service",
  team_invites: "a team invite", tutor_profiles: "a public profile", workspaces: "business settings",
};
// What people call the fields, and the columns behind each one.
const FIELDS: Record<string, [string, string[]]> = {
  name: ["Name", ["name", "student_name", "parent_name", "label", "title"]], contact: ["Phone or email", ["phone", "email"]],
  time: ["Date or time", ["start_at", "end_at", "start_time", "end_time", "day", "weekday"]], status: ["Status", ["status", "stage", "active", "hidden"]],
  person: ["Who it is with", ["provider_id", "assigned_to"]], notes: ["Notes and tags", ["notes", "tags", "custom"]], role: ["Role", ["role"]],
  price: ["Price or length", ["price_cents", "duration_min", "capacity"]], settings: ["Rules and details", ["settings", "labels", "address", "hours", "slug"]],
};
const NAMED = [["contacts", "name"], ["services", "name"], ["providers", "name"], ["bookings", "student_name"]] as const; // records with a name to show or search
const MATCHES = 50; // most records of each kind a name search follows
const SKIP = ["updated_at", "changed_by", "phone_key"]; // bookkeeping, not something a person changed
const TONE = { insert: "teal", update: "amber", delete: "red" } as const;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const VERB = { insert: "Added", update: "Changed", delete: "Deleted" } as const;
type Entry = { id: number; table_name: string; row_id: string | null; action: keyof typeof VERB; actor: string | null; changed: string[]; at: string };

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ show?: string; page?: string; from?: string; to?: string; who?: string; did?: string; field?: string; name?: string }> }) {
  const q = await searchParams;
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) redirect("/dashboard");
  const w = hub.workspace, v = vocab(w);
  // Anything in the address that isn't one of the choices is ignored.
  const known = (x: string | undefined, list: object) => (typeof x === "string" && Object.hasOwn(list, x) ? x : "");
  const isDay = (x?: string) => typeof x === "string" && DAY.test(x) && !Number.isNaN(Date.parse(`${x}T00:00:00Z`));
  const team = await teamOf(w);
  const show = known(q.show, GROUPS) || known(q.show, WHAT) || "all"; // a group, or one kind of record
  const did = known(q.did, VERB), field = known(q.field, FIELDS);
  const by = q.who === "bot" || team.some((t) => t.user_id === q.who) ? q.who! : "";
  const name = String(q.name ?? "").trim().slice(0, 60);
  let from = isDay(q.from) ? q.from! : "", to = isDay(q.to) ? q.to! : "";
  if (from && to && from > to) [from, to] = [to, from];
  const filtered = show !== "all" || !!(did || field || by || name || from || to);
  const page = Math.min(Math.max(1, Math.floor(Number(q.page)) || 1), 200);
  const db = await supabaseServer();

  let query = db.from("audit_log").select("id,table_name,row_id,action,actor,changed,at").eq("workspace_id", w.id);
  const tables: readonly string[] | null = show in GROUPS ? GROUPS[show as keyof typeof GROUPS][1] : [show];
  if (tables) query = query.in("table_name", [...tables]);
  if (from) query = query.gte("at", midnight(from, w.timezone).toISOString());
  if (to) query = query.lt("at", midnight(addDays(to, 1), w.timezone).toISOString());
  if (did) query = query.eq("action", did);
  if (by) query = by === "bot" ? query.is("actor", null) : query.eq("actor", by);
  if (field) query = query.overlaps("changed", FIELDS[field][1]);
  // The log keeps ids, not names, so a name is looked up first. A deleted record has no name left to find.
  let tooMany = false;
  if (name) {
    const like = `%${name.replace(/[\\%_]/g, "\\$&")}%`;
    const found = await Promise.all(NAMED.filter(([t]) => !tables || tables.includes(t)).map(async ([t, column]) =>
      (await db.from(t).select("id").eq("workspace_id", w.id).ilike(column, like).order("created_at", { ascending: false }).limit(MATCHES + 1)).data ?? []));
    tooMany = found.some((x) => x.length > MATCHES);
    query = query.in("row_id", found.flatMap((x) => x.slice(0, MATCHES).map((r) => r.id as string)));
  }
  const start = (page - 1) * PER_PAGE;
  const [{ data, error }, steps] = await Promise.all([query.order("at", { ascending: false }).order("id", { ascending: false }).range(start, start + PER_PAGE), setupSteps(w)]);
  const rows = ((data ?? []) as Entry[]).slice(0, PER_PAGE), more = (data?.length ?? 0) > PER_PAGE;

  // put a name to the records that still exist
  const names = new Map<string, string>();
  await Promise.all(NAMED.map(async ([table, column]) => {
    const ids = [...new Set(rows.filter((r) => r.table_name === table && r.row_id).map((r) => r.row_id!))];
    if (!ids.length) return;
    const found = await db.from(table).select(`id,${column}`).eq("workspace_id", w.id).in("id", ids);
    for (const x of (found.data ?? []) as unknown as Record<string, string>[]) names.set(x.id, x[column]);
  }));

  const who = (uid: string | null) => (!uid ? "Bot or website" : uid === hub.userId ? "You" : (team.find((t) => t.user_id === uid)?.email ?? "A former teammate"));
  const time = new Intl.DateTimeFormat("en-SG", { timeZone: w.timezone, hour: "numeric", minute: "2-digit", hour12: true });
  const day = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-SG", { timeZone: "UTC", ...o }).format(new Date(`${d}T00:00:00Z`));
  const today = ymdIn(w.timezone, new Date());
  const dayName = (d: string) => (d === today ? "Today" : d === addDays(today, -1) ? "Yesterday" : day(d, { weekday: "long", day: "numeric", month: "long", year: d.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric" }));
  const fields = (list: string[]) => [...new Set(list.filter((c) => !SKIP.includes(c)).map((c) =>
    Object.values(FIELDS).find(([, columns]) => columns.includes(c))?.[0] ?? c.replace(/_(id|at)$/, "").replace(/_/g, " ").replace(/^./, (x) => x.toUpperCase())))];
  const kind = (t: string) => { const x = (WHAT[t] ?? t).replace(/^an? /, ""); return x[0].toUpperCase() + x.slice(1); };

  // The same filters with something changed. Changing a filter goes back to the first page.
  const now = { from, to, who: by, did, show: show === "all" ? "" : show, name, field, page: "" };
  const href = (o: Partial<typeof now>) => {
    const sp = new URLSearchParams(Object.entries({ ...now, ...o }).filter(([, x]) => x));
    return `/dashboard/settings/activity${sp.size ? `?${sp}` : ""}`;
  };
  const keep = (...without: string[]) => Object.entries(now).filter(([k, x]) => x && !without.includes(k)).map(([k, x]) => <input type="hidden" key={k} name={k} value={x} />);
  const pick = (label: string, o: Partial<typeof now>, on: boolean) => <a key={label} href={href(o)} aria-current={on ? "true" : undefined}>{label}</a>;
  const spans: [string, string, string][] = [["Any time", "", ""], ["Today", today, today], ["Yesterday", addDays(today, -1), addDays(today, -1)], ["Last 7 days", addDays(today, -6), today], ["Last 30 days", addDays(today, -29), today]];
  const short = (d: string) => day(d, { day: "numeric", month: "short" });
  const span = spans.find(([, a, z]) => a === from && z === to)?.[0] ?? (from && to ? (from === to ? short(from) : `${short(from)} to ${short(to)}`) : from ? `From ${short(from)}` : `Until ${short(to)}`);
  const showing = show in GROUPS ? GROUPS[show as keyof typeof GROUPS][0] : kind(show);

  // One line per thing that happened, under its day. Repeats of the same thing in the same minute share a line.
  type Line = Entry & { n: number; clock: string };
  const days: { day: string; lines: Line[] }[] = [];
  for (const r of rows) {
    const d = ymdIn(w.timezone, new Date(r.at)), clock = time.format(new Date(r.at));
    if (days.at(-1)?.day !== d) days.push({ day: d, lines: [] });
    const lines = days.at(-1)!.lines, last = lines.at(-1);
    const unnamed = (x: Entry) => !x.row_id || !names.has(x.row_id);
    if (last && last.clock === clock && last.actor === r.actor && last.action === r.action && last.table_name === r.table_name && unnamed(last) && unnamed(r) && String(last.changed) === String(r.changed)) last.n++;
    else lines.push({ ...r, n: 1, clock });
  }

  return (
    <SettingsFrame hub={hub} v={v} at="activity" steps={steps} wide>
      <Head sign="activity" title="Activity log" line="Who changed what, and when." action={filtered && <a className="btn" href="/dashboard/settings/activity">Clear filters</a>} />
      <div className="logbar">
        <form className="logname" method="get" action="/dashboard/settings/activity" role="search">
          {keep("name")}
          <button type="submit" aria-label="Search"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4" /></svg></button>
          <input key={name} type="search" name="name" aria-label="Search by name" placeholder="Search by name" maxLength={60} defaultValue={name} />
        </form>
        <Menu label="When" value={span} on={!!(from || to)}>
          {spans.map(([label, a, z]) => pick(label, { from: a, to: z }, a === from && z === to))}
          <form className="fdates" method="get" action="/dashboard/settings/activity">
            {keep("from", "to")}
            <label>From<input className="input" type="date" name="from" max={today} defaultValue={from} /></label>
            <label>To<input className="input" type="date" name="to" max={today} defaultValue={to} /></label>
            <button className="btn sm primary" type="submit">Show these dates</button>
          </form>
        </Menu>
        <Menu label="Who" value={by ? who(by === "bot" ? null : by) : "Anyone"} on={!!by}>
          {pick("Anyone", { who: "" }, !by)}
          {team.map((t) => pick(who(t.user_id), { who: t.user_id }, by === t.user_id))}
          {pick("Bot or website", { who: "bot" }, by === "bot")}
        </Menu>
        <Menu label="What happened" value={[did && VERB[did as keyof typeof VERB], (show !== "all" || !did) && showing].filter(Boolean).join(", ")} on={!!did || show !== "all"}>
          <div className="fseg">{pick("All", { did: "" }, !did)}{Object.entries(VERB).map(([k, x]) => pick(x, { did: k }, did === k))}</div>
          {Object.entries(GROUPS).map(([k, [label]]) => pick(label, { show: k === "all" ? "" : k }, show === k))}
          <h4>Just one kind</h4>
          <div className="fkinds">{Object.keys(WHAT).filter((t) => !(t in GROUPS)).map((t) => pick(kind(t), { show: t }, show === t))}</div>
        </Menu>
        <Menu label="Fields changed" value={field ? FIELDS[field][0] : "Any"} on={!!field}>
          {pick("Any", { field: "" }, !field)}
          {Object.entries(FIELDS).map(([k, [label]]) => pick(label, { field: k }, field === k))}
        </Menu>
      </div>
      {name && <p className="note lognote">{tooMany ? `Many records have this name, so only the newest ${MATCHES} of each kind are searched.` : "Deleted records can't be found by name."}</p>}
      {error ? <div className="empty"><h3>The log didn&apos;t load</h3><p>Try again in a moment.</p></div>
        : rows.length === 0 && filtered ? <div className="empty"><h3>Nothing matches</h3><p>Try fewer filters, or <a href="/dashboard/settings/activity">clear them all</a>.</p></div>
        : rows.length === 0 ? <div className="empty"><h3>Nothing here yet</h3><p>Changes made from now on show up here.</p></div> : (
          <table className="log">
            <thead><tr><th>When</th><th>Who</th><th>What happened</th><th>Fields changed</th></tr></thead>
            {days.map((d) => (
              <tbody key={d.day}>
                <tr className="logday"><th colSpan={4} scope="rowgroup">{dayName(d.day)}</th></tr>
                {d.lines.map((r) => {
                  const called = r.row_id ? names.get(r.row_id) : undefined, person = who(r.actor);
                  return (
                    <tr key={r.id}>
                      <td className="lt">{r.clock}</td>
                      <td className="lw"><span title={person}><i aria-hidden>{r.actor ? (r.actor === hub.userId ? hub.email : person)[0].toUpperCase() : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 8V4M8 4h8M5 8h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM9 13v1M15 13v1" /></svg>}</i>{person}</span></td>
                      <td className="lh"><span className={`tag ${TONE[r.action]}`}>{VERB[r.action]}</span> {kind(r.table_name)}
                        {called && <> · {r.table_name === "contacts" ? <a href={`/dashboard/customers/${r.row_id}`}>{called}</a> : <b>{called}</b>}</>}
                        {r.n > 1 && <span className="lx">{" "}×&nbsp;{r.n}</span>}</td>
                      <td className="lf">{r.action === "update" && fields(r.changed).map((x) => <span className="tag" key={x}>{x}</span>)}</td>
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
        )}
      {(page > 1 || more) && (
        <nav className="logpages" aria-label="Pages">
          {page > 1 ? <a className="btn" href={href({ page: page > 2 ? String(page - 1) : "" })}>← Newer</a> : <span />}
          <span className="note">Page {page}</span>
          {more ? <a className="btn" href={href({ page: String(page + 1) })}>Older →</a> : <span />}
        </nav>
      )}
    </SettingsFrame>
  );
}
