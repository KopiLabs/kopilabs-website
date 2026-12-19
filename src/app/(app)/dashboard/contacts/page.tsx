import { redirect } from "next/navigation";
import { contactsAndBookings, getHub, vocab, type Contact, type ContactBooking } from "@/lib/hub";
import { Shell } from "../Shell";

export const dynamic = "force-dynamic";

const initials = (s: string) => s.split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase();
const STATUS: Record<string, string> = { confirmed: "Booked", attended: "Attended", no_show: "No-show", cancelled: "Cancelled", late_cancelled: "Late cancel" };

export default async function ContactsPage({ searchParams }: { searchParams: Promise<{ q?: string; c?: string }> }) {
  const q = await searchParams;
  if (q.c) redirect(`/dashboard/contacts/${encodeURIComponent(q.c)}`); // old links
  const hub = await getHub();
  if (!hub.workspace) return null;
  const w = hub.workspace, v = vocab(w);
  const { contacts, bookings } = await contactsAndBookings(w);
  const tz = w.timezone;
  const now = Date.now();
  const fmt = (iso: string) => new Intl.DateTimeFormat("en-SG", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)).replace(" am", "am").replace(" pm", "pm");

  const byId = new Map(contacts.map((c) => [c.id, c]));
  const kids = new Map<string, Contact[]>();
  for (const c of contacts) if (c.kind === "student" && c.parent_id) kids.set(c.parent_id, [...(kids.get(c.parent_id) ?? []), c]);
  // a row is a booker, or a student with no booker on file (a provider may only be allowed to see the student)
  const tops = contacts.filter((c) => c.kind === "parent" || !c.parent_id || !byId.has(c.parent_id));
  const bookingsOf = (c: Contact) => {
    const ids = new Set([c.id, ...(kids.get(c.id) ?? []).map((k) => k.id)]);
    return bookings.filter((b) => (b.parent_contact_id && ids.has(b.parent_contact_id)) || (b.student_contact_id && ids.has(b.student_contact_id)));
  };

  const term = (q.q ?? "").trim().toLowerCase().slice(0, 60);
  const digits = term.replace(/\D/g, "");
  const match = (c: Contact) => {
    if (!term) return true;
    const own = [c, ...(kids.get(c.id) ?? [])];
    return own.some((x) => x.name.toLowerCase().includes(term) || (x.email ?? "").toLowerCase().includes(term) || (digits.length >= 3 && (x.phone ?? "").replace(/\D/g, "").includes(digits)));
  };
  const rows = tops.filter(match);
  return (
    <Shell hub={hub} v={v} active="contacts">
      <div className="top"><h1>{v.contacts}</h1><span className="date">{rows.length}{term ? " found" : ""}</span></div>
      <div className="content">
        <form method="get" action="/dashboard/contacts" className="ctool">
          <input className="input" type="search" name="q" defaultValue={q.q ?? ""} placeholder={`Search ${v.contacts.toLowerCase()} by name, phone or email`} aria-label="Search" />
          <button className="btn" type="submit">Search</button>
          {term && <a className="btn ghost" href="/dashboard/contacts">Clear</a>}
        </form>
        <section className="panel">
          {rows.length === 0 ? (
            <div className="empty">
              <h3>{term ? "No match" : `No ${v.contacts.toLowerCase()} yet`}</h3>
              <p>{term ? "Try a different spelling or part of the phone number." : `They show up here when someone books through the bot or your page, or when you add a booking.`}</p>
            </div>
          ) : (
            <div className="rows">
              {rows.map((c) => {
                const bs = bookingsOf(c).filter((b) => b.status !== "cancelled" && b.status !== "late_cancelled");
                const next = [...bs].filter((b) => new Date(b.start_at).getTime() > now).sort((a, b) => a.start_at.localeCompare(b.start_at))[0];
                const names = (kids.get(c.id) ?? []).map((k) => k.name).filter((n) => n.toLowerCase() !== c.name.toLowerCase());
                return (
                  <a className="row crow" key={c.id} href={`/dashboard/contacts/${c.id}`}>
                    <span className="av">{initials(c.name)}</span>
                    <div>
                      <b>{c.name}</b>
                      <p>{[c.phone, names.length ? `${v.clients}: ${names.join(", ")}` : ""].filter(Boolean).join(" · ") || "No phone on file"}</p>
                    </div>
                    <div className="meta hide-s">{next ? <>Next: {fmt(next.start_at)}</> : bs.length ? "No upcoming" : "Nothing booked"}<br />{bs.length} {(bs.length === 1 ? v.session : v.sessions).toLowerCase()}</div>
                    <span className={`tag ${c.chat_id ? "teal" : ""} hide-s`}>{c.chat_id ? "On Telegram" : "Not on bot"}</span>
                  </a>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </Shell>
  );
}
