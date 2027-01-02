import { pageAll } from "@/lib/page-all";
import { nextInstalment, planWithState, statusLabel } from "@/lib/invoice-data";
import { redirect } from "next/navigation";
import { getHub, vocab, ymdIn } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { money } from "@/lib/money";
import { addMonth, isMonth, monthName as fullMonth } from "@/lib/month-bill";
import { loadMonth } from "@/lib/month-bill-data";
import { headers } from "next/headers";
import { linkBase } from "@/lib/public-doc";
import { CopyButton } from "./[id]/CopyLink";
import { ToInvoice } from "./ToInvoice";
import { Shell } from "../Shell";
import { Flash } from "../Flash";
import { addPackage, saveInvoiceDetails, setPackageActive } from "../invoice-actions";
import { Submit } from "../../Busy";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // a big centre's invoices for a month are made one after another

const FLASH: Record<string, [string, boolean]> = { saved: ["Invoice details saved.", true], email: ["That email looks wrong.", false], pkgadded: ["Package added.", true], pkgsaved: ["Saved.", true], pkgdup: ["A package with that name already exists.", false], pkgbad: ["Enter a name, how many are included (1 to 200) and a price.", false], payid: ["That PayNow number or UEN looks wrong. Use a Singapore mobile number or your UEN.", false], failed: ["Something went wrong. Please try again.", false] };
type InvSettings = { paynow?: string; note?: string; uen?: string; email?: string; terms?: string; paynow_id?: string; auto_send?: boolean; auto_booking?: boolean };
const COLS = "id,number,customer_name,issued_on,due_on,status,total_cents,paid_cents,refunded_cents,paid_on,source";
type Row = { id: string; number: string; customer_name: string; issued_on: string; due_on: string | null; status: string; total_cents: number; paid_cents: number; refunded_cents: number; paid_on: string | null; source: string; planNote?: string; overdueCents?: number };
type Pkg = { id: string; name: string; sessions: number; price_cents: number; active: boolean };

const ms = (d: string) => new Date(`${d}T00:00:00`).getTime();
const daysBetween = (a: string, b: string) => Math.round((ms(a) - ms(b)) / 86400000);
const day = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-SG", { day: "numeric", month: "short", year: "numeric" });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join("") || "?";

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ m?: string; tab?: string; q?: string; month?: string }> }) {
  const { m, tab: asked, q, month: askedMonth } = await searchParams;
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) redirect("/dashboard");
  const w = hub.workspace, v = vocab(w);
  const db = await supabaseServer();
  // search and the Paid / Void lists are read from the database (the page only holds the latest 300, every unpaid invoice and this month for its totals)
  const wantTab = ["paid", "void"].includes(asked ?? "") ? (asked as string) : "";
  const term = (q ?? "").trim().toLowerCase().replace(/[,()%*\\]/g, " ").trim();
  const count = (status?: string) => { let c = db.from("invoices").select("id", { count: "exact", head: true }).eq("workspace_id", w.id); if (status) c = c.eq("status", status); return c; };
  const [inv, ws, pk, openInv, monthInv, steps, nAll, nPaid, nVoid, found] = await Promise.all([
    db.from("invoices").select(COLS).eq("workspace_id", w.id).order("seq", { ascending: false }).limit(300),
    db.from("workspaces").select("settings").eq("id", w.id).single(),
    db.from("packages").select("id,name,sessions,price_cents,active").eq("workspace_id", w.id).order("active", { ascending: false }).order("name"),
    pageAll<Row>((a, b) => db.from("invoices").select(COLS).eq("workspace_id", w.id).eq("status", "unpaid").order("seq", { ascending: false }).range(a, b)),
    pageAll<Row>((a, b) => db.from("invoices").select(COLS).eq("workspace_id", w.id).gte("issued_on", `${ymdIn(w.timezone, new Date()).slice(0, 7)}-01`).order("seq", { ascending: false }).range(a, b)),
    pageAll<{ invoice_id: string; seq: number; due_on: string; amount_cents: number }>((a, b) => db.from("invoice_instalments").select("invoice_id,seq,due_on,amount_cents").eq("workspace_id", w.id).order("invoice_id").order("seq").range(a, b)),
    count(), count("paid"), count("void"),
    term || wantTab
      ? (() => {
          let f = db.from("invoices").select(COLS).eq("workspace_id", w.id);
          if (wantTab) f = f.eq("status", wantTab);
          if (term) f = f.or(`number.ilike.%${term}%,customer_name.ilike.%${term}%`);
          return f.order("seq", { ascending: false }).limit(300);
        })()
      : Promise.resolve({ data: [] as Row[] }),
  ]);
  const packages = (pk.data ?? []) as Pkg[];
  const today = ymdIn(w.timezone, new Date());
  const month = today.slice(0, 7);
  // The list shows the latest 300, but the totals above it must count every unpaid invoice and everything issued this month, however many there are
  const recent = (inv.data ?? []) as Row[];
  const byId = new Map<string, Row>();
  for (const r of [...recent, ...((openInv.data ?? []) as Row[]), ...((monthInv.data ?? []) as Row[])]) byId.set(r.id, r);
  const byNumber = (a: Row, b: Row) => b.number.length - a.number.length || (a.number < b.number ? 1 : -1);
  const all = [...byId.values()].sort(byNumber); // what the totals above are worked out from
  const pool = new Map(byId); // plus whatever search or the Paid / Void tab found, so those rows get their plan details too
  for (const r of (found.data ?? []) as Row[]) if (!pool.has(r.id)) pool.set(r.id, r);
  // an invoice on a monthly plan is due on its next instalment's date, not on the last one
  const stepsBy = new Map<string, { seq: number; due_on: string; amount_cents: number }[]>();
  for (const s of (steps.data ?? []) as { invoice_id: string; seq: number; due_on: string; amount_cents: number }[]) stepsBy.set(s.invoice_id, [...(stepsBy.get(s.invoice_id) ?? []), s]);
  for (const r of pool.values()) {
    const rows = stepsBy.get(r.id);
    const plan = r.status === "unpaid" && rows ? planWithState(rows, Number(r.paid_cents), today) : [];
    const nx = nextInstalment(plan);
    if (nx) { r.overdueCents = plan.filter((p) => p.state === "overdue").reduce((s, p) => s + p.amount - p.covered, 0); r.due_on = nx.dueOn; r.planNote = `Payment ${nx.seq} of ${nx.of}: ${money(nx.amount - nx.covered)}`; }
  }
  const isLate = (r: Row) => r.status === "unpaid" && !!r.due_on && r.due_on < today;
  const unpaid = all.filter((r) => r.status === "unpaid");
  const late = all.filter(isLate);
  const billedNow = all.filter((r) => r.status !== "void" && r.issued_on.startsWith(month));
  const paidAll = all.filter((r) => r.status === "paid" && r.paid_on);
  const avgDays = paidAll.length ? Math.round(paidAll.reduce((s, r) => s + daysBetween(r.paid_on as string, r.issued_on), 0) / paidAll.length) : null;
  const sum = (rs: Row[]) => rs.reduce((s, r) => s + Number(r.total_cents), 0);
  const owing = (rs: Row[]) => rs.reduce((s, r) => s + Number(r.total_cents) - Number(r.paid_cents), 0); // what is still to collect: the total less any part payments
  const set = ((ws.data?.settings as { invoice?: InvSettings } | null)?.invoice) ?? {};
  const batch = /^billed_(\d+)_(\d+)$/.exec(m ?? ""), made = Number(batch?.[1]), missed = Number(batch?.[2]);
  const flash: [string, boolean] | undefined = batch ? [`${plural(made, "invoice", "invoices")} created.${missed ? ` ${missed} not created, because something changed or didn't work. Check them below and try again.` : ""}`, !missed] : m ? FLASH[m] : undefined;
  const unit = v.sessions.toLowerCase(); // whatever this business calls a booking: lessons, appointments, sessions
  const monthName = new Date(`${today}T00:00:00`).toLocaleDateString("en-SG", { month: "long" });

  const TABS: [string, string, number | null][] = [
    ["all", "All", nAll.count ?? all.length],
    // not needed when every booking already gets its own invoice
    ...(set.auto_booking ? [] : [["todo", "To invoice", null] as [string, string, null]]), ["unpaid", "Unpaid", unpaid.length], ["overdue", "Overdue", late.length],
    ["paid", "Paid", nPaid.count ?? 0], ["void", "Void", nVoid.count ?? 0],
    ["packages", "Packages", packages.filter((p) => p.active).length], ["details", "Invoice details", null],
  ];
  const tab = TABS.some(([id]) => id === asked) ? (asked as string) : "all";
  const href = (id: string) => (id === "all" ? "/dashboard/invoices" : `/dashboard/invoices?tab=${id}`);
  const matching = [...pool.values()]
    .filter((r) => tab === "all" || (tab === "overdue" ? isLate(r) : r.status === tab))
    .filter((r) => !term || r.number.toLowerCase().includes(term) || r.customer_name.toLowerCase().includes(term))
    .sort(byNumber);
  const shown = matching.slice(0, 300); // the page never draws more than 300 rows, so it stays fast however many invoices there are
  // each unpaid invoice's live link, so Copy link works from the list (in small batches: the address of a request has a length limit)
  const openIds = shown.filter((r) => r.status === "unpaid").map((r) => r.id as string), linkOf = new Map<string, string>();
  for (let n = 0; n < openIds.length; n += 60) {
    const { data } = await db.from("invoice_links").select("invoice_id,token").is("revoked_at", null).in("invoice_id", openIds.slice(n, n + 60));
    (data ?? []).forEach((l) => linkOf.set(l.invoice_id as string, l.token as string));
  }
  const base = linkBase((await headers()).get("host"));
  const listing = !["packages", "details", "todo"].includes(tab);
  // who still needs an invoice: the whole list on its own tab, and one line above All for this month
  const words = { session: v.session.toLowerCase(), sessions: unit };
  const todoMonth = tab === "todo" && isMonth(askedMonth) && askedMonth >= addMonth(month, -12) && askedMonth <= addMonth(month, 2) ? askedMonth : month;
  const todo = tab === "todo" ? await loadMonth(db, w, todoMonth, words) : tab === "all" && !term && !set.auto_booking ? await loadMonth(db, w, month, words).catch(() => null) : null;
  const waiting = tab === "all" && todo ? todo.rows.filter((r) => !r.billed).length : 0;

  return (
    <Shell hub={hub} v={v} active="invoices">
      <div className="top"><h1>Invoices <span className="count">{nAll.count ?? all.length}</span></h1><div className="add"><a className="btn primary" href="/dashboard/invoices/new">New invoice</a></div></div>
      <div className="content money">
        {flash && <Flash key={m} text={flash[0]} ok={flash[1]} />}

        {listing && <section className="kpis" aria-label="Money at a glance">
          <div className="kpi"><small>Unpaid</small><strong>{money(owing(unpaid))}</strong><span>{plural(unpaid.length, "invoice", "invoices")} waiting</span></div>
          <div className="kpi"><small>Overdue</small><strong className={late.length ? "red" : undefined}>{money(late.reduce((s, r) => s + (r.overdueCents ?? Number(r.total_cents) - Number(r.paid_cents)), 0))}</strong><span>{late.length ? `${plural(late.length, "invoice", "invoices")} past the due date` : "nothing late"}</span></div>
          <div className="kpi"><small>Invoiced in {monthName}</small><strong>{money(sum(billedNow))}</strong><span>{plural(billedNow.length, "invoice", "invoices")} issued</span></div>
          <div className="kpi"><small>Time to get paid</small><strong>{avgDays === null ? "–" : plural(avgDays, "day", "days")}</strong><span>on average, from issue to payment</span></div>
        </section>}

        <nav className={`tabs${listing ? " invtabs2" : ""}`} aria-label="Show">
          {TABS.map(([id, label, n]) => (
            <a key={id} href={href(id)} aria-current={tab === id ? "page" : undefined} className={id === "packages" ? "gap" : undefined}>{label}{n !== null && <span>{n}</span>}</a>
          ))}
        </nav>

        {tab === "todo" && todo && <ToInvoice data={todo} month={todoMonth} now={month} today={today} words={words} stamp={m ?? ""} />}

        {waiting > 0 && <section className="panel todobar"><p><b>{plural(waiting, "customer", "customers")}</b> with {unit} in {fullMonth(month)} {waiting === 1 ? "has" : "have"} no invoice for them yet.</p><a className="btn sm" href="/dashboard/invoices?tab=todo">See who</a></section>}

        {listing && (
          <>
            {matching.length > shown.length && <p className="note crosslink">Showing the latest 300 of {matching.length}. Search by invoice number or customer to find older ones. The totals above count every invoice.</p>}
            {tab === "paid" && <p className="note crosslink">Money received, by month and method, is on the <a href="/dashboard/payments">Payments</a> page.</p>}
            <form className="invfind" action="/dashboard/invoices" method="get">
              {tab !== "all" && <input type="hidden" name="tab" value={tab} />}
              <input className="input grow" type="search" name="q" defaultValue={q ?? ""} placeholder="Search by invoice number or customer" aria-label="Search invoices" />
              <button className="btn" type="submit">Search</button>
            </form>
            <section className="panel">
              {shown.length === 0 ? (
                <div className="empty">
                  <h3>{all.length === 0 ? "No invoices yet" : "Nothing here"}</h3>
                  <p>{all.length === 0 ? "Create one from a customer's page, or choose New invoice." : term ? "No invoice matches that search." : "No invoices in this view."}</p>
                  {all.length === 0 && <p><a className="btn primary" href="/dashboard/invoices/new">New invoice</a></p>}
                </div>
              ) : (
                <table className="tbl invlist ptable t-inv">
                  <thead><tr><th>Invoice</th><th>Customer</th><th>Due</th><th className="r">Amount</th><th>Status</th><th></th></tr></thead>
                  <tbody>
                    {shown.map((r) => {
                      const lateBy = isLate(r) ? daysBetween(today, r.due_on as string) : 0;
                      const left = r.status === "unpaid" && r.due_on && !isLate(r) ? daysBetween(r.due_on, today) : null;
                      return (
                        <tr key={r.id}>
                          <td><a className="invno" href={`/dashboard/invoices/${r.id}`}>{r.number}</a><div className="sub">Issued {day(r.issued_on)}{r.source === "bot" && <span className="tag teal asked">Asked in the chat</span>}{r.source === "booking" && <span className="tag teal asked">From a booking</span>}</div></td>
                          <td><div className="who"><span className="av">{initials(r.customer_name)}</span><b>{r.customer_name}</b></div></td>
                          <td>
                            {r.status === "paid" ? <span className="soft">Paid {r.paid_on ? day(r.paid_on) : ""}</span>
                              : r.status === "void" || !r.due_on ? <span className="soft">–</span>
                              : <><div>{day(r.due_on)}</div><div className={`sub${lateBy ? " late" : ""}`}>{lateBy ? `${plural(lateBy, "day", "days")} late` : left === 0 ? "due today" : `in ${plural(left as number, "day", "days")}`}</div>{r.planNote && <div className="sub">{r.planNote}</div>}</>}
                          </td>
                          <td className={`r amt${r.status === "void" ? " struck" : ""}`}>{money(Number(r.total_cents))}{r.status === "unpaid" && Number(r.paid_cents) > 0 && <small className="amt-sub">{money(Number(r.total_cents) - Number(r.paid_cents))} left</small>}</td>
                          <td className="statuscell">{lateBy ? <span className="tag red">Overdue</span> : <span className={`tag ${statusLabel(r.status, Number(r.paid_cents), Number(r.refunded_cents))[1]}`}>{statusLabel(r.status, Number(r.paid_cents), Number(r.refunded_cents))[0]}</span>}{r.status === "unpaid" && <a className="btn sm primary" href={`/dashboard/invoices/${r.id}#record`}>Record payment</a>}</td>
                          <td className="r">{linkOf.has(r.id as string) && <CopyButton url={`${base}/i/${linkOf.get(r.id as string)}`} />}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </section>
          </>
        )}

        {tab === "packages" && (
          <div className="addform">
            <section className="panel addsec">
              <div><h2>Your packages</h2><p className="note">Bundles you sell up front, like 10 {unit} for a set price. Add one to an invoice and, once it is paid, the customer holds the {unit} as credits.</p></div>
              <div className="pkglist">
                {packages.length === 0 && <p className="note">No packages yet. Add your first below.</p>}
                {packages.map((p) => (
                  <div className={`pkgrow${p.active ? "" : " off"}`} key={p.id}>
                    <div><b>{p.name}</b><p className="note">{plural(p.sessions, unit.replace(/s$/, ""), unit)} · {money(p.price_cents)}{p.active ? "" : " · hidden from new invoices"}</p></div>
                    <form action={setPackageActive}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="active" value={p.active ? "0" : "1"} /><Submit className="btn sm">{p.active ? "Hide" : "Show again"}</Submit></form>
                  </div>
                ))}
              </div>
            </section>
            <form action={addPackage} className="addform">
              <section className="panel addsec">
                <div><h2>Add a package</h2><p className="note">Hide a package instead of deleting it, so old invoices still make sense.</p></div>
                <div className="addfields">
                  <label className="field wide">Name<input className="input" name="name" maxLength={80} placeholder={`10 ${unit}`} required /></label>
                  <label className="field">How many {unit}<input className="input" name="sessions" inputMode="numeric" placeholder="10" required /></label>
                  <label className="field">Price ($)<input className="input" name="price" inputMode="decimal" placeholder="600.00" required /></label>
                </div>
              </section>
              <div className="addbar"><Submit className="btn primary">Add package</Submit></div>
            </form>
          </div>
        )}

        {tab === "details" && (
          <form action={saveInvoiceDetails} className="addform">
            <section className="panel addsec">
              <div><h2>Your business</h2><p className="note">Printed at the top of every invoice and receipt. Your business name, address and phone come from Settings.</p></div>
              <div className="addfields">
                <label className="field">Business registration number (UEN)<input className="input" name="uen" defaultValue={set.uen ?? ""} maxLength={30} placeholder="201912345A" /></label>
                <label className="field">Business email<input className="input" name="email" type="email" defaultValue={set.email ?? ""} maxLength={120} placeholder="accounts@yourbusiness.sg" /></label>
              </div>
            </section>
            <section className="panel addsec">
              <div><h2>Getting paid</h2><p className="note">Add a PayNow number or UEN and unpaid invoices show a QR code customers can scan with any banking app.</p></div>
              <div className="addfields">
                <label className="field wide">PayNow number or UEN, for the QR code<input className="input" name="paynow_id" defaultValue={set.paynow_id ?? ""} maxLength={30} placeholder="9123 4567 or 201912345A" /></label>
                <label className="field wide">How customers pay<textarea className="input" name="paynow" rows={3} defaultValue={set.paynow ?? ""} maxLength={400} placeholder={"PayNow to UEN 201912345A\nBank transfer: DBS 123-456789-0"} /></label>
              </div>
            </section>
            <section className="panel addsec">
              <div><h2>Sending</h2><p className="note">Every unpaid invoice has a private link you can copy and send. Turn this on and the chat bot also sends each new invoice to the customer's chat, when they have one.</p></div>
              <div className="addfields">
                <label className="check wide"><input type="checkbox" name="auto_send" defaultChecked={!!set.auto_send} /> Send new invoices to the customer's chat automatically</label>
                <label className="check wide"><input type="checkbox" name="auto_booking" defaultChecked={!!set.auto_booking} /> Create an invoice for each booking automatically</label>
                <p className="note wide">Applies to bookings made after you turn this on, for services with a price (not free trials), and not for customers who still have unused package lessons. If a booking is cancelled before the invoice is paid, the invoice is voided.</p>
              </div>
            </section>
            <section className="panel addsec">
              <div><h2>Wording</h2><p className="note">The small print and the sign-off at the bottom of the page.</p></div>
              <div className="addfields">
                <label className="field wide">Terms<textarea className="input" name="terms" rows={3} defaultValue={set.terms ?? ""} maxLength={600} placeholder="Fees are non-refundable. Please pay by the due date." /></label>
                <label className="field wide">Closing line<input className="input" name="note" defaultValue={set.note ?? ""} maxLength={300} placeholder="Thank you for your support." /></label>
              </div>
            </section>
            <div className="addbar"><Submit className="btn primary">Save</Submit></div>
          </form>
        )}
      </div>
    </Shell>
  );
}
