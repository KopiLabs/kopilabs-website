import { addDays, contactsAndBookings, getHub, ROLE_NAMES, teamOf, vocab, waNumber, ymdIn, type Contact, type ContactBooking } from "@/lib/hub";
import { nextInstalment, planWithState } from "@/lib/invoice-data";
import { money } from "@/lib/money";
import { supabaseServer } from "@/lib/supabase";
import { saveFieldValues } from "../../field-actions";
import { Shell } from "../../Shell";
import { Icon } from "./icons";
import { deleteCustomer } from "./delete";
import { FilePick, FollowUpForm, Timeline, type TimelineItem } from "./ui";
import { useCredit } from "../../package-actions";
import { addFollowUp, addNote, deleteFile, saveContact, saveMarketing, setFollowUpDone, uploadFile } from "../../contact-actions";
import Confirm from "../../Confirm";
import { KeepForm, Submit } from "../../../Busy";
import { FLASH } from "./says";

export const dynamic = "force-dynamic";

const initials = (s: string) => s.split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase();
const STATUS: Record<string, string> = { confirmed: "Booked", attended: "Attended", no_show: "No-show", cancelled: "Cancelled", late_cancelled: "Late cancel" };
const SOURCES: Record<string, string> = { bot: "Chat bot", web: "Booking page", walk_in: "Walk-in", phone: "Phone call", referral: "Referral", other: "Other" };

// One customer, as the team sees them: key facts, a timeline of everything, follow-ups, details, consent and documents.
// Row level security limits what comes back, so a staff member who opens a customer they don't serve gets "not found".
export default async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string }> }) {
  const { id } = await params;
  const { m } = await searchParams;
  const hub = await getHub();
  if (!hub.workspace) return null;
  const w = hub.workspace, v = vocab(w), tz = w.timezone, now = Date.now();
  const canManage = hub.role !== "provider"; // owner, admin, front desk
  const { contacts, bookings } = await contactsAndBookings(w);

  const byId = new Map(contacts.map((c) => [c.id, c]));
  const found = byId.get(id);
  if (!found) {
    // Also what staff see for a customer they don't serve (the database hides it from them), so say so without naming anyone.
    return (
      <Shell hub={hub} v={v} active="contacts">
        <div className="top"><a className="crumb" href="/dashboard/customers">{v.contacts}</a><span className="crumb-sep" aria-hidden>›</span><h1>Not found</h1></div>
        <div className="content">
          <section className="panel"><div className="empty"><h3>We couldn&apos;t find that customer</h3><p>They may have been removed, or you may not have access to them.</p><p><a className="btn" href="/dashboard/customers">Back to {v.contacts.toLowerCase()}</a></p></div></section>
        </div>
      </Shell>
    );
  }
  const cust: Contact = found.kind === "student" && found.parent_id && byId.has(found.parent_id) ? byId.get(found.parent_id)! : found;
  const kids = contacts.filter((c) => c.kind === "student" && c.parent_id === cust.id);
  const ids = new Set([cust.id, ...kids.map((k) => k.id)]);
  // booking for yourself makes a student record with your own name, so tell the two apart
  const same = (k: Contact) => k.name.trim().toLowerCase() === cust.name.trim().toLowerCase();
  const self = v.guardian ? kids.find(same) : undefined;
  const others = kids.filter((k) => k !== self);
  const role = !v.guardian ? "" : others.length ? v.guardian : self ? `Adult ${v.client.toLowerCase()}` : "";
  const mine: ContactBooking[] = bookings.filter((b) => (b.parent_contact_id && ids.has(b.parent_contact_id)) || (b.student_contact_id && ids.has(b.student_contact_id)));

  const supabase = await supabaseServer();
  const [x, n, msg, fus, fl, team] = await Promise.all([
    supabase.from("contacts").select("tags,source,assigned_to,marketing_ok,marketing_ok_at,consent_at").eq("id", cust.id).maybeSingle(),
    supabase.from("activity").select("id,kind,body,created_at,created_by").eq("contact_id", cust.id).order("created_at", { ascending: false }).limit(50),
    supabase.from("messages").select("id,direction,body,created_at").eq("contact_id", cust.id).order("created_at", { ascending: false }).limit(30),
    supabase.from("follow_ups").select("id,title,due_at,done_at,assigned_to").eq("contact_id", cust.id).order("due_at").limit(50),
    canManage ? supabase.from("contact_files").select("id,path,name,size_bytes,created_at").eq("contact_id", cust.id).order("created_at", { ascending: false }).limit(30) : Promise.resolve({ data: [] }),
    teamOf(w),
  ]);
  const extra = (x.data ?? {}) as { tags?: string[] | null; source?: string | null; assigned_to?: string | null; marketing_ok?: boolean; marketing_ok_at?: string | null; consent_at?: string | null };
  const tags = extra.tags ?? [];
  const who = (uid: string | null | undefined) => (!uid ? "" : uid === hub.userId ? "You" : (team.find((t) => t.user_id === uid)?.email ?? "A former teammate"));
  const notes = ((n.data ?? []) as { id: string; kind: string; body: string; created_at: string; created_by: string | null }[]).map((r) => ({ ...r, by: r.created_by ? who(r.created_by) : "The bot" }));
  const health = notes.filter((r) => r.kind === "health"), plain = notes.filter((r) => r.kind !== "health");
  const messages = (msg.data ?? []) as { id: string; direction: "in" | "out"; body: string; created_at: string }[];
  const followUps = (fus.data ?? []) as { id: string; title: string; due_at: string; done_at: string | null; assigned_to: string | null }[];
  const files = (fl.data ?? []) as { id: string; path: string; name: string; size_bytes: number; created_at: string }[];
  const urls = new Map<string, string>();
  if (files.length) {
    const signed = await supabase.storage.from("contact-files").createSignedUrls(files.map((f) => f.path), 300);
    for (const s of signed.data ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  }

  const fmt = (iso: string) => new Intl.DateTimeFormat("en-SG", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)).replace(" am", "am").replace(" pm", "pm");
  const dateOnly = (iso: string) => new Intl.DateTimeFormat("en-SG", { timeZone: tz, day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
  const size = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
  const done = mine.filter((b) => b.status === "attended").length, noShow = mine.filter((b) => b.status === "no_show").length;
  const nextUp = mine.filter((b) => b.status === "confirmed" && new Date(b.start_at).getTime() > now).sort((a, b) => a.start_at.localeCompare(b.start_at))[0];
  const upcomingCount = mine.filter((b) => b.status === "confirmed" && new Date(b.start_at).getTime() > now).length;
  const openFollowUps = followUps.filter((f) => !f.done_at), closedFollowUps = followUps.filter((f) => f.done_at);
  // the business's own boxes; the database leaves out any this person may not see
  const [fieldRes, valueRes] = await Promise.all([
    supabase.from("custom_fields").select("id,label,type,options").eq("workspace_id", w.id).eq("entity", "contact").eq("hidden", false).order("sort").order("label"),
    supabase.from("contact_field_values").select("field_id,value").eq("contact_id", cust.id),
  ]);
  const { data: creditRows } = hub.role === "provider" ? { data: [] } : await supabase.from("customer_packages").select("id,name,sessions_total,sessions_used,created_at").eq("contact_id", cust.id).order("created_at", { ascending: false });
  const credits = (creditRows ?? []) as { id: string; name: string; sessions_total: number; sessions_used: number }[];
  // what they still owe, the most overdue first. Money is for the owner and admins only (row level security says so too).
  const seesMoney = hub.role === "owner" || hub.role === "admin";
  const openBills = seesMoney ? await supabase.from("invoices").select("id,number,due_on,total_cents,paid_cents,invoice_instalments(seq,due_on,amount_cents)").eq("workspace_id", w.id).eq("status", "unpaid").in("contact_id", [...ids]).limit(200) : null;
  const today = ymdIn(tz, new Date(now));
  const bills = ((openBills?.data ?? []) as { id: string; number: string; due_on: string | null; total_cents: number; paid_cents: number; invoice_instalments: { seq: number; due_on: string; amount_cents: number }[] }[]).map((r) => {
    const plan = [...r.invoice_instalments].sort((a, b) => a.seq - b.seq), next = plan.length ? nextInstalment(planWithState(plan, Number(r.paid_cents), today)) : null; // on a monthly plan the next payment's date counts
    return { id: r.id, number: r.number, due: next?.dueOn ?? r.due_on, owes: Number(r.total_cents) - Number(r.paid_cents), part: next ? `Payment ${next.seq} of ${next.of} (${money(next.amount - next.covered)}) ` : "" };
  }).sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9"));
  const owes = bills.reduce((s, r) => s + r.owes, 0), lateBills = bills.filter((r) => r.due && r.due < today).length;
  const boxes = (fieldRes.data ?? []) as { id: string; label: string; type: string; options: string[] }[];
  const answers = new Map((valueRes.data ?? []).map((r) => [r.field_id as string, r.value as string]));
  const flash = m ? FLASH[m] : undefined;
  const source = extra.source ?? (cust.chat_id ? "bot" : null);
  const owner = extra.assigned_to ? who(extra.assigned_to) : "";

  const monthOf = (iso: string) => new Intl.DateTimeFormat("en-SG", { timeZone: tz, month: "long", year: "numeric" }).format(new Date(iso));
  const items: (TimelineItem & { at: string; upcoming: boolean })[] = [
    ...mine.map((b): TimelineItem & { at: string; upcoming: boolean } => {
      const upcoming = b.status === "confirmed" && new Date(b.start_at).getTime() > now;
      const bad = b.status === "no_show" || b.status === "late_cancelled";
      return {
        key: `b${b.id}`, at: b.start_at, upcoming, group: upcoming ? "Coming up" : monthOf(b.start_at), type: "booking",
        icon: b.status === "attended" ? "done" : bad ? "alert" : b.status === "cancelled" ? "x" : "booking",
        tone: upcoming || b.status === "attended" ? "teal" : bad ? "red" : b.status === "cancelled" ? "muted" : "plain",
        title: `${b.service?.name ?? "Booking"} with ${b.provider?.name ?? "—"}`,
        detail: b.student_name && b.student_name !== cust.name ? b.student_name : undefined, when: fmt(b.start_at),
        tag: upcoming ? ["Upcoming", "teal"] : [STATUS[b.status] ?? b.status, b.status === "attended" ? "teal" : bad ? "red" : ""],
      };
    }),
    ...plain.map((r) => ({ key: `n${r.id}`, at: r.created_at, upcoming: false, group: monthOf(r.created_at), type: "note" as const, icon: "note" as const, tone: "amber" as const, title: `Note by ${r.by}`, detail: r.body, quote: true, when: dateOnly(r.created_at) })),
    ...messages.map((r) => ({ key: `m${r.id}`, at: r.created_at, upcoming: false, group: monthOf(r.created_at), type: "message" as const, icon: r.direction === "in" ? "message" as const : "reply" as const, tone: r.direction === "in" ? "teal" as const : "plain" as const, title: r.direction === "in" ? "Message from the customer" : "Reply from the team", detail: r.body, quote: true, when: dateOnly(r.created_at) })),
    ...closedFollowUps.map((f) => ({ key: `f${f.id}`, at: f.done_at!, upcoming: false, group: monthOf(f.done_at!), type: "other" as const, icon: "done" as const, tone: "teal" as const, title: `Follow-up completed: ${f.title}`, when: dateOnly(f.done_at!) })),
    { key: "added", at: cust.created_at, upcoming: false, group: monthOf(cust.created_at), type: "other", icon: "added", tone: "plain", title: "Customer added", detail: source ? `Source: ${SOURCES[source]}` : undefined, when: dateOnly(cust.created_at) },
  ];
  // Coming up first (soonest first), then everything else newest first.
  const timeline: TimelineItem[] = [
    ...items.filter((i) => i.upcoming).sort((x, y) => x.at.localeCompare(y.at)),
    ...items.filter((i) => !i.upcoming).sort((x, y) => y.at.localeCompare(x.at)),
  ].slice(0, 80);
  const todayYmd = ymdIn(tz, new Date(now));
  const quick = [{ label: "Today", ymd: todayYmd }, { label: "Tomorrow", ymd: addDays(todayYmd, 1) }, { label: "In 3 days", ymd: addDays(todayYmd, 3) }, { label: "Next week", ymd: addDays(todayYmd, 7) }];
  const teamChoices = canManage ? team.map((t) => ({ id: t.user_id, label: `${t.email} (${ROLE_NAMES[t.role]})` })) : undefined;
  const dueState = (iso: string): [string, "late" | "today" | "soon"] => {
    const d = ymdIn(tz, new Date(iso)), short = new Intl.DateTimeFormat("en-SG", { timeZone: tz, day: "numeric", month: "short" }).format(new Date(iso));
    return d < todayYmd ? [`Overdue · ${short}`, "late"] : d === todayYmd ? ["Due today", "today"] : [`Due ${short}`, "soon"];
  };

  return (
    <Shell hub={hub} v={v} active="contacts">
      <div className="top">
        <a className="crumb" href="/dashboard/customers">{v.contacts}</a><span className="crumb-sep" aria-hidden>›</span><h1>{cust.name}</h1>
      </div>
      <div className="content">
        <section className="panel cust-card">
          <span className="av big">{initials(cust.name)}</span>
          <div className="cust-id">
            <h2>{cust.name}</h2>
            <p>
              {role && <span className="tag teal">{role}</span>}
              {cust.chat_id ? <span className="tag teal">On Telegram</span> : <span className="tag">Not on the bot</span>}
              {cust.status !== "active" && <span className="tag amber">{cust.status}</span>}
              {tags.map((t) => <span className="tag" key={t}>{t}</span>)}
            </p>
          </div>
          <div className="cust-acts">
            {cust.phone && <a className="btn" href={`tel:${cust.phone.replace(/[^\d+]/g, "")}`}>Call</a>}
            {cust.phone && <a className="btn" href={`https://wa.me/${waNumber(cust.phone)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
            {(hub.role === "owner" || hub.role === "admin") && <a className="btn" href={`/dashboard/invoices/new?for=${cust.id}`}>Create invoice</a>}
            <a className="btn primary" href={`/dashboard/calendar?new=1&for=${cust.id}`}>New booking</a>
          </div>
          {kids.length > 0 && (
            <div className="cust-learn">
              <h3>{others.length ? `${v.clients}${v.guardian ? ` under ${cust.name}` : ""}` : self ? "Learning for themselves" : v.clients}</h3>
              <ul className="cust-kids">
                {kids.map((k) => (
                  <li key={k.id}><span className="av">{initials(k.name)}</span><span><b>{k.name}</b>
                    <em>{[k === self ? "Themselves" : v.guardian ? v.client : "", k.level, k.school].filter(Boolean).join(" · ") || "No details added"}</em></span></li>
                ))}
              </ul>
            </div>
          )}
          <dl className="facts">
            {seesMoney && <div><dt>Owes</dt><dd className={lateBills ? "late" : undefined}>{openBills?.error ? "Didn't load. Refresh the page." : owes > 0 ? money(owes) : "Nothing"}</dd></div>}
            <div><dt>Phone</dt><dd>{cust.phone || "Not on file"}</dd></div>
            <div><dt>Email</dt><dd>{cust.email || "Not on file"}</dd></div>
            <div><dt>Account owner</dt><dd>{owner || "Unassigned"}</dd></div>
            <div><dt>Source</dt><dd>{source ? SOURCES[source] : "Not recorded"}</dd></div>
            <div><dt>Customer since</dt><dd>{dateOnly(cust.created_at)}</dd></div>
          </dl>
        </section>

        {flash && <div className={flash[1] ? "ok-bar" : "alert-bar"} role="status">{flash[0]}</div>}

        {bills.length > 0 && (
          <section className="panel" aria-label="Money owed">
            <header><span>Owes {money(owes)}</span><span className="note">{bills.length === 1 ? "1 unpaid invoice" : `${bills.length} unpaid invoices`}{lateBills > 0 && `, ${lateBills} overdue`}</span></header>
            <ul className="needs">
              {bills.slice(0, 5).map((r) => {
                const isLate = !!r.due && r.due < today;
                return (
                  <li className="need" key={r.id}>
                    <div><b>{money(r.owes)} on <a href={`/dashboard/invoices/${r.id}`}>{r.number}</a></b>
                      <p className={isLate ? "late" : undefined}>{r.due ? `${r.part}${r.part ? (isLate ? "was due" : "due") : isLate ? "Was due" : "Due"} ${dateOnly(`${r.due}T12:00:00+08:00`)}` : "No due date"}</p></div>
                    <span className="acts"><a className="btn sm" href={`/dashboard/invoices/${r.id}#record`} aria-label={`Record payment for ${r.number}`}>Record payment</a></span>
                  </li>
                );
              })}
              {bills.length > 5 && <li><a className="need-more" href={`/dashboard/invoices?tab=unpaid&q=${encodeURIComponent(cust.name)}`}>{bills.length - 5} more unpaid</a></li>}
            </ul>
          </section>
        )}

        <section className="kpis" aria-label="At a glance">
          <div className="kpi"><small>Visits</small><strong>{done}</strong><span>attended</span></div>
          <div className="kpi"><small>No-shows</small><strong className={noShow ? "red" : undefined}>{noShow}</strong><span>missed without notice</span></div>
          <div className="kpi"><small>Total booked</small><strong>{mine.length}</strong><span>all time</span></div>
          <div className="kpi"><small>Next booking</small><strong className="when">{nextUp ? fmt(nextUp.start_at) : "None"}</strong><span>{nextUp ? nextUp.service?.name ?? "" : "nothing scheduled"}</span></div>
        </section>

        <div className="grid">
          <div className="cust-col">
            <section className="panel">
              <header><span>Timeline</span><span className="note">Everything that has happened with this customer</span></header>
              <Timeline items={timeline}>
                <form action={addNote} className="pbody stack">
                  <input type="hidden" name="id" value={cust.id} /><input type="hidden" name="kind" value="note" />
                  <textarea className="input" name="body" rows={2} maxLength={2000} placeholder="Write a note for the team, e.g. prefers weekday afternoons" aria-label="Note" />
                  <div><Submit className="btn primary">Add note</Submit></div>
                </form>
              </Timeline>
            </section>

            <section className="panel">
              <header><span>Details</span></header>
              <KeepForm action={saveContact} className="pbody">
                <input type="hidden" name="id" value={cust.id} />
                <div className="fgrid">
                  <label className="note">Name<input className="input" name="name" defaultValue={cust.name} maxLength={80} required /></label>
                  <label className="note">Status
                    <select className="input" name="status" defaultValue={cust.status}>
                      <option value="active">Active</option><option value="paused">Paused</option><option value="left">Left</option>
                    </select>
                  </label>
                  <label className="note">Phone<input className="input" name="phone" defaultValue={cust.phone ?? ""} maxLength={20} /></label>
                  <label className="note">Email<input className="input" name="email" type="email" defaultValue={cust.email ?? ""} maxLength={120} /></label>
                  {canManage && (
                    <>
                      <label className="note">Account owner
                        <select className="input" name="assigned_to" defaultValue={extra.assigned_to ?? ""}>
                          <option value="">Unassigned</option>
                          {team.map((t) => <option key={t.user_id} value={t.user_id}>{t.email} ({ROLE_NAMES[t.role]})</option>)}
                        </select>
                      </label>
                      <label className="note">Source
                        <select className="input" name="source" defaultValue={extra.source ?? ""}>
                          <option value="">Not recorded</option>
                          {Object.entries(SOURCES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                        </select>
                      </label>
                    </>
                  )}
                  <label className="note wide">Tags (separate with commas)<input className="input" name="tags" defaultValue={tags.join(", ")} maxLength={200} placeholder="VIP, trial" /></label>
                </div>
                <div><Submit className="btn primary">Save details</Submit></div>
              </KeepForm>
            </section>

            {boxes.length > 0 && (
              <section className="panel">
                <header><span>Additional details</span>{(hub.role === "owner" || hub.role === "admin") && <a className="note" href="/dashboard/settings/fields">Edit fields</a>}</header>
                <form action={saveFieldValues} className="pbody">
                  <input type="hidden" name="contact" value={cust.id} />
                  <input type="hidden" name="fields" value={boxes.map((b) => b.id).join(",")} />
                  <div className="fgrid">
                    {boxes.map((b) => (
                      <label className="note" key={b.id}>{b.label}
                        {b.type === "select" || b.type === "checkbox" ? (
                          <select className="input" name={`f_${b.id}`} defaultValue={answers.get(b.id) ?? ""}>
                            <option value="">Not answered</option>
                            {b.type === "checkbox" ? <><option value="true">Yes</option><option value="false">No</option></>
                              : [...new Set([...b.options, ...(answers.has(b.id) ? [answers.get(b.id)!] : [])])].map((o) => <option key={o} value={o}>{o}</option>)}
                          </select>
                        ) : <input className="input" name={`f_${b.id}`} type={b.type === "number" ? "number" : b.type === "date" ? "date" : "text"} step={b.type === "number" ? "any" : undefined} maxLength={500} defaultValue={answers.get(b.id) ?? ""} />}
                      </label>
                    ))}
                  </div>
                  <div><Submit className="btn primary">Save</Submit></div>
                </form>
              </section>
            )}

            {canManage && (
              <section className="panel">
                <header><span>Documents</span><span className="note">{files.length}</span></header>
                <div className="pbody">
                  {files.length === 0 && <p className="note">No documents yet.</p>}
                  {files.map((f) => (
                    <div className="fu" key={f.id}>
                      <div>
                        {urls.get(f.path) ? <a href={urls.get(f.path)} target="_blank" rel="noreferrer"><b>{f.name}</b></a> : <b>{f.name}</b>}
                        <p className="note">{size(f.size_bytes)} · {dateOnly(f.created_at)}</p>
                      </div>
                      <Confirm trigger="Remove" title="Remove this document?">
                        <p className="note">{f.name} is deleted for good. This cannot be undone.</p>
                        <form action={deleteFile}>
                          <input type="hidden" name="id" value={cust.id} /><input type="hidden" name="file" value={f.id} />
                          <Submit className="btn sm danger">Yes, remove it</Submit>
                        </form>
                      </Confirm>
                    </div>
                  ))}
                  <FilePick action={uploadFile} id={cust.id} />
                  <p className="note">Only the owner, admin and front desk can see documents.</p>
                </div>
              </section>
            )}
          </div>

          <div className="cust-col">
            {credits.length > 0 && (
              <section className="panel">
                <header><span>Packages</span><span className="note">{credits.reduce((s, c) => s + c.sessions_total - c.sessions_used, 0)} {v.sessions.toLowerCase()} left</span></header>
                <div className="pbody">
                  {credits.map((c) => (
                    <div className="credit" key={c.id}>
                      <div><b>{c.name}</b><p className="note">{c.sessions_used} of {c.sessions_total} used</p></div>
                      <div className="left" aria-label={`${c.sessions_total - c.sessions_used} ${v.sessions.toLowerCase()} left`}>{c.sessions_total - c.sessions_used} left</div>
                      <div>
                        <form action={useCredit}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="customer" value={cust.id} /><input type="hidden" name="delta" value="1" /><Submit className="btn sm" disabled={c.sessions_used >= c.sessions_total}>Use one</Submit></form>{" "}
                        <form action={useCredit}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="customer" value={cust.id} /><input type="hidden" name="delta" value="-1" /><Submit className="btn sm ghost" disabled={c.sessions_used === 0}>Undo</Submit></form>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
            <section className="panel">
              <header><span>Follow-ups</span><span className="note">{openFollowUps.length} open</span></header>
              <div className="pbody">
                <p className="note">Reminders for your team, like calling back or sending a quote. Tick the circle when it&apos;s done.</p>
                {openFollowUps.length === 0 && (
                  <div className="fu-empty"><span className="drop-ico"><Icon name="done" /></span><div><b>Nothing to follow up</b><p className="note">You&apos;re all caught up with this customer.</p></div></div>
                )}
                {openFollowUps.map((f) => {
                  const [label, state] = dueState(f.due_at);
                  return (
                    <form action={setFollowUpDone} className={`fu-card ${state}`} key={f.id}>
                      <input type="hidden" name="id" value={cust.id} /><input type="hidden" name="fu" value={f.id} /><input type="hidden" name="done" value="1" />
                      <Submit className="fu-tick" aria-label={`Mark done: ${f.title}`} title="Mark as done"><Icon name="done" /></Submit>
                      <div><b>{f.title}</b><p className="note"><span className="due">{label}</span>{f.assigned_to ? ` · ${who(f.assigned_to)}` : ""}</p></div>
                    </form>
                  );
                })}
                <details className="addfu">
                  <summary className="btn"><Icon name="added" /> Add a follow-up</summary>
                  <FollowUpForm action={addFollowUp} id={cust.id} quick={quick} team={teamChoices} />
                </details>
              </div>
            </section>

            <section className="panel">
              <header><span>Health and allergies</span></header>
              <div className="pbody">
                {health.length === 0 && <p className="note">Nothing noted.</p>}
                {health.map((r) => <div key={r.id}><b>{r.body}</b><p className="note">{r.by} · {dateOnly(r.created_at)}</p></div>)}
                <form action={addNote} className="stack">
                  <input type="hidden" name="id" value={cust.id} /><input type="hidden" name="kind" value="health" />
                  <input className="input" name="body" maxLength={2000} placeholder="e.g. allergic to peanuts" aria-label="Health or allergy note" />
                  <div><Submit className="btn">Add</Submit></div>
                </form>
                <p className="note">Anyone who can open this customer can read this.</p>
              </div>
            </section>

            <section className="panel">
              <header><span>Consent and preferences</span></header>
              <div className="pbody">
                <p className="note">Service messages (bookings, reminders): <b>{extra.consent_at ? `agreed on ${dateOnly(extra.consent_at)}` : "not recorded yet"}</b></p>
                {canManage ? (
                  <form action={saveMarketing} className="stack">
                    <input type="hidden" name="id" value={cust.id} />
                    <label className="check"><input type="checkbox" name="marketing_ok" defaultChecked={!!extra.marketing_ok} /> Happy to receive promotions and news</label>
                    {extra.marketing_ok && extra.marketing_ok_at && <p className="note">Opted in on {dateOnly(extra.marketing_ok_at)}</p>}
                    <div><Submit className="btn">Save preference</Submit></div>
                  </form>
                ) : (
                  <p className="note">Promotions and news: <b>{extra.marketing_ok ? "allowed" : "not allowed"}</b></p>
                )}
              </div>
            </section>

            {(hub.role === "owner" || hub.role === "admin") && (
              <section className="panel">
                <header><span>Personal data</span></header>
                <div className="pbody">
                  <p className="note">Answer a request for a copy of what is held about {cust.name}{kids.length > 0 ? ` and ${kids.map((k) => k.name).join(", ")}` : ""}: bookings, messages, notes, consent, documents (names only), invoices and payments, as a file you can send them.</p>
                  <div><a className="btn" href={`/dashboard/customers/${cust.id}/export`}>Download their data</a></div>
                </div>
              </section>
            )}

            {(hub.role === "owner" || hub.role === "admin") && (
              <details className="panel delbox" open={m?.startsWith("del_")}>
                <summary>Delete customer</summary>
                <div className="pbody">
                  <p className="note">Removes {cust.name}{kids.length > 0 ? ` and ${kids.map((k) => k.name).join(", ")}` : ""}, with their notes, messages, documents, consent record and every copy of their name, phone number and chat details. Their private invoice links stop working. Invoices and payments stay, as you must keep your accounts. Past bookings stay in reports without the name. This cannot be undone.</p>
                  {upcomingCount > 0 ? (
                    <p className="note"><b>{upcomingCount} upcoming booking{upcomingCount === 1 ? "" : "s"}.</b> Cancel {upcomingCount === 1 ? "it" : "them"} before deleting.</p>
                  ) : (
                      <form action={deleteCustomer} className="stack delform">
                        <input type="hidden" name="id" value={cust.id} />
                        <label className="note"><span>Type <b>{cust.name}</b> to confirm</span><input className="input" name="confirm" autoComplete="off" required /></label>
                        <div><Submit className="btn danger">Delete permanently</Submit></div>
                      </form>
                  )}
                </div>
              </details>
            )}
          </div>
        </div>
      </div>
    </Shell>
  );
}
