import { redirect } from "next/navigation";
import { contactsAndBookings, getHub, vocab, type Contact, type ContactBooking, waNumber } from "@/lib/hub";
import { Shell } from "../Shell";
import { CopyNumber, FilterForm } from "./ui";

export const dynamic = "force-dynamic";

const initials = (s: string) => s.split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase();
const TABS = [["all", "All"], ["upcoming", "Upcoming"], ["none", "Nothing coming up"], ["nobot", "Not on Telegram"]] as const;
type Tab = (typeof TABS)[number][0];
type Params = { m?: string; q?: string; c?: string; tab?: string; status?: string; with?: string; tag?: string; sort?: string };
type Row = { c: Contact; kids: Contact[]; next?: ContactBooking; last?: ContactBooking; count: number; withWho: Set<string> };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Params> }) {
  const q = await searchParams;
  if (q.c) redirect(`/dashboard/customers/${encodeURIComponent(q.c)}`); // old links
  const hub = await getHub();
  if (!hub.workspace) return null;
  const w = hub.workspace, v = vocab(w);
  const { contacts, bookings } = await contactsAndBookings(w);
  const now = Date.now();
  const day = (iso: string) => new Intl.DateTimeFormat("en-SG", { timeZone: w.timezone, day: "numeric", month: "short" }).format(new Date(iso));
  const time = (iso: string) => new Intl.DateTimeFormat("en-SG", { timeZone: w.timezone, weekday: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)).replace(" am", "am").replace(" pm", "pm");

  const byId = new Map(contacts.map((c) => [c.id, c]));
  const kids = new Map<string, Contact[]>();
  for (const c of contacts) if (c.kind === "student" && c.parent_id) kids.set(c.parent_id, [...(kids.get(c.parent_id) ?? []), c]);
  // a row is a booker, or a student with no booker on file (a provider may only be allowed to see the student)
  const tops = contacts.filter((c) => c.kind === "parent" || !c.parent_id || !byId.has(c.parent_id));
  const all: Row[] = tops.map((c) => {
    const own = kids.get(c.id) ?? [];
    const ids = new Set([c.id, ...own.map((k) => k.id)]);
    const bs = bookings
      .filter((b) => (b.parent_contact_id && ids.has(b.parent_contact_id)) || (b.student_contact_id && ids.has(b.student_contact_id)))
      .filter((b) => b.status !== "cancelled" && b.status !== "late_cancelled")
      .sort((a, b) => a.start_at.localeCompare(b.start_at));
    return {
      c, kids: own, count: bs.length,
      next: bs.find((b) => new Date(b.start_at).getTime() > now),
      last: bs.filter((b) => new Date(b.start_at).getTime() <= now).pop(),
      withWho: new Set(bs.map((b) => b.provider?.name).filter((n): n is string => !!n)),
    };
  });

  const term = (q.q ?? "").trim().toLowerCase().slice(0, 60);
  const digits = term.replace(/\D/g, "");
  const status = ["active", "paused", "left"].includes(q.status ?? "") ? q.status! : "";
  const who = q.with ?? "", tag = q.tag ?? "", sort = ["next", "last", "new"].includes(q.sort ?? "") ? q.sort! : "name";
  const tab: Tab = TABS.some(([id]) => id === q.tab) ? (q.tab as Tab) : "all";
  const inTab = (r: Row, t: Tab) => (t === "upcoming" ? !!r.next : t === "none" ? !r.next : t === "nobot" ? !r.c.chat_id : true);

  // search and filters first, so the tab counts say what each tab would show
  const found = all.filter((r) => {
    const own = [r.c, ...r.kids];
    if (term && !own.some((x) => x.name.toLowerCase().includes(term) || (x.email ?? "").toLowerCase().includes(term) || (digits.length >= 3 && (x.phone ?? "").replace(/\D/g, "").includes(digits)))) return false;
    if (status && r.c.status !== status) return false;
    if (who && !r.withWho.has(who)) return false;
    return !tag || own.some((x) => x.tags?.includes(tag));
  });
  const rows = found.filter((r) => inTab(r, tab)).sort((a, b) => {
    if (sort === "next") return (a.next?.start_at ?? "9").localeCompare(b.next?.start_at ?? "9");
    if (sort === "last") return (b.last?.start_at ?? "").localeCompare(a.last?.start_at ?? "");
    if (sort === "new") return b.c.created_at.localeCompare(a.c.created_at);
    return a.c.name.localeCompare(b.c.name);
  });

  const teachers = [...new Set(all.flatMap((r) => [...r.withWho]))].sort();
  const tags = [...new Set(contacts.flatMap((c) => c.tags ?? []))].sort();
  const filtered = !!(term || status || who || tag);
  const href = (t: Tab) => {
    const p = new URLSearchParams(Object.entries({ tab: t === "all" ? "" : t, q: q.q ?? "", status, with: who, tag, sort: sort === "name" ? "" : sort }).filter(([, x]) => x));
    return `/dashboard/customers${p.size ? `?${p}` : ""}`;
  };

  return (
    <Shell hub={hub} v={v} active="contacts">
      <div className="top">
        <h1>{v.contacts}</h1><span className="date">{all.length}</span>
        {hub.role !== "provider" && (
          <span className="add">
            {(hub.role === "owner" || hub.role === "admin") && <a className="btn" href="/dashboard/customers/import">Import list</a>}
            <a className="btn primary" href="/dashboard/customers/new">Add customer</a>
          </span>
        )}
      </div>
      <div className="content">
        {q.m === "deleted" && <div className="ok-bar" role="status">Customer deleted.</div>}
        <nav className="tabs" aria-label="Show">
          {TABS.map(([id, label]) => (
            <a key={id} href={href(id)} aria-current={tab === id ? "page" : undefined}>{label}<span>{found.filter((r) => inTab(r, id)).length}</span></a>
          ))}
        </nav>
        <FilterForm>
          {tab !== "all" && <input type="hidden" name="tab" value={tab} />}
          <input className="input grow" type="search" name="q" defaultValue={q.q ?? ""} placeholder="Search by name, phone or email" aria-label="Search" />
          <select className="input" name="status" defaultValue={status} aria-label="Status">
            <option value="">Any status</option><option value="active">Active</option><option value="paused">Paused</option><option value="left">Left</option>
          </select>
          {teachers.length > 1 && (
            <select className="input" name="with" defaultValue={who} aria-label={v.provider}>
              <option value="">Any {v.provider.toLowerCase()}</option>{teachers.map((t) => <option key={t}>{t}</option>)}
            </select>
          )}
          {tags.length > 0 && (
            <select className="input" name="tag" defaultValue={tag} aria-label="Tag">
              <option value="">Any tag</option>{tags.map((t) => <option key={t}>{t}</option>)}
            </select>
          )}
          <select className="input" name="sort" defaultValue={sort} aria-label="Sort by">
            <option value="name">Sort: name</option><option value="next">Sort: next {v.session.toLowerCase()}</option><option value="last">Sort: last {v.session.toLowerCase()}</option><option value="new">Sort: newest</option>
          </select>
          <button className="btn" type="submit">Search</button>
          {filtered && <a className="btn ghost" href={tab === "all" ? "/dashboard/customers" : `/dashboard/customers?tab=${tab}`}>Clear</a>}
        </FilterForm>
        <section className="panel">
          {rows.length === 0 ? (
            <div className="empty">
              <h3>{all.length ? "No one matches" : `No ${v.contacts.toLowerCase()} yet`}</h3>
              <p>{all.length ? "Try another tab, or clear the search and filters." : "They show up here when someone books through the bot or your page, or when you add them."}</p>
              {!all.length && hub.role !== "provider" && (
                <p><a className="btn primary" href="/dashboard/customers/new">Add customer</a>{(hub.role === "owner" || hub.role === "admin") && <> <a className="btn" href="/dashboard/customers/import">Import list</a></>}</p>
              )}
            </div>
          ) : (
            <div className="custtable">
              <div className="crowline chead" aria-hidden="true"><span>Name</span><span>Phone</span><span>Next {v.session.toLowerCase()}</span><span>Last {v.session.toLowerCase()}</span><span>Status</span></div>
              {rows.map(({ c, kids: own, next, last, count }) => {
                const names = own.map((k) => k.name).filter((n) => n.toLowerCase() !== c.name.toLowerCase());
                return (
                  <div className="crowline" key={c.id}>
                    <a className="cname" href={`/dashboard/customers/${c.id}`}>
                      <span className="av">{initials(c.name)}</span>
                      <span><b>{c.name}</b><em>{names.length ? `${v.guardian ? `${v.guardian} of` : `${v.clients}:`} ${names.join(", ")}` : `${v.guardian && own.length ? `Adult ${v.client.toLowerCase()} · ` : ""}${count} ${(count === 1 ? v.session : v.sessions).toLowerCase()}`}</em></span>
                    </a>
                    <span className="cphone">
                      {c.phone ? (
                        <>
                          {c.phone}
                          <span className="quick">
                            <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`}>Call</a>
                            <a href={`https://wa.me/${waNumber(c.phone)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
                            <CopyNumber phone={c.phone} />
                          </span>
                        </>
                      ) : <span className="note">No phone</span>}
                    </span>
                    <span data-label="Next">{next ? <>{day(next.start_at)}<em>{time(next.start_at)}</em></> : <span className="note">None</span>}</span>
                    <span data-label="Last">{last ? day(last.start_at) : <span className="note">None</span>}</span>
                    <span className="ctags">
                      {c.status !== "active" && <span className="tag amber">{c.status === "paused" ? "Paused" : "Left"}</span>}
                      <span className={`tag${c.chat_id ? " teal" : ""}`}>{c.chat_id ? "On Telegram" : "Not on bot"}</span>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </Shell>
  );
}
