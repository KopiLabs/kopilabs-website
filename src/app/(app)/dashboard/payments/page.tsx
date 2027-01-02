import { redirect } from "next/navigation";
import { getHub, vocab, ymdIn } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { money } from "@/lib/money";
import { METHODS } from "@/lib/invoice-data";
import { REASONS, REFUND_REASONS, enteredLate, loadRefunds, liveRefund, firstPaymentMonth, isMonth, live, loadPayments, monthRange, proofLinks, weekStart } from "@/lib/payments";
import { Shell } from "../Shell";

export const dynamic = "force-dynamic";

const day = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-SG", { day: "numeric", month: "short", year: "numeric" });
const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-SG", { month: "long", year: "numeric" });
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join("") || "?";
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ month?: string; method?: string }> }) {
  const q = await searchParams;
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) redirect("/dashboard");
  const v = vocab(hub.workspace);
  const db = await supabaseServer();
  const today = ymdIn(hub.workspace.timezone, new Date());
  const thisMonth = today.slice(0, 7);
  const month = isMonth(q.month) ? q.month : thisMonth;
  // read only the days this page shows (the chosen month, and this week and today for the top boxes), so the totals stay right however many payments there are
  const mr = monthRange(month), monday0 = weekStart(today);
  const everything = await loadPayments(db, hub.workspace.id, { from: [mr.from, monday0].sort()[0], to: [mr.to, today].sort().reverse()[0] });
  const all = everything.filter(live); // money received: reversed payments are listed below but never counted
  const firstMonth = await firstPaymentMonth(db, hub.workspace.id);
  const method = q.method && METHODS[q.method] ? q.method : "";
  const refundsAll = await loadRefunds(db, hub.workspace.id, mr);
  const refundsShown = refundsAll.filter((r) => liveRefund(r) && (!method || r.method === method));
  const refundedSum = refundsShown.reduce((s, r) => s + r.amount_cents, 0);
  const sum = (rs: { total_cents: number }[]) => rs.reduce((s, r) => s + r.total_cents, 0);

  const monthsBetween: string[] = [];
  for (let [y, m] = (firstMonth ?? thisMonth).split("-").map(Number); `${y}-${String(m).padStart(2, "0")}` <= thisMonth; m === 12 ? (y++, (m = 1)) : m++) monthsBetween.push(`${y}-${String(m).padStart(2, "0")}`);
  const months = [...new Set([thisMonth, month, ...monthsBetween])].sort().reverse();
  const inMonth = all.filter((p) => p.paid_on.startsWith(month));
  const shown = inMonth.filter((p) => !method || p.payment_method === method);
  const listed = everything.filter((p) => p.paid_on.startsWith(month) && (!method || p.payment_method === method));
  const reversedCount = listed.length - shown.length;
  const drawn = listed.slice(0, 300); // only 300 rows are drawn so the page stays fast; the totals and the CSV cover every payment of the month
  const proofs = await proofLinks(db, drawn);
  const monday = weekStart(today);
  const todays = all.filter((p) => p.paid_on === today), week = all.filter((p) => p.paid_on >= monday && p.paid_on <= today);
  const split = Object.keys(METHODS).map((m) => ({ m, total: sum(inMonth.filter((p) => p.payment_method === m)), n: inMonth.filter((p) => p.payment_method === m).length })).filter((x) => x.n > 0).sort((a, b) => b.total - a.total);
  const top = Math.max(1, ...split.map((x) => x.total));
  const exportHref = `/dashboard/payments/export?month=${month}${method ? `&method=${method}` : ""}`;

  return (
    <Shell hub={hub} v={v} active="payments">
      <div className="top"><h1>Payments <span className="count">{all.length}</span></h1><div className="add"><a className="btn" href={exportHref}>Download CSV</a></div></div>
      <div className="content money">
        <section className="kpis" aria-label="Money received">
          <div className="kpi"><small>Received today</small><strong>{money(sum(todays))}</strong><span>{plural(todays.length, "payment", "payments")}</span></div>
          <div className="kpi"><small>This week</small><strong>{money(sum(week))}</strong><span>{plural(week.length, "payment", "payments")} since Monday</span></div>
          <div className="kpi"><small>{monthName(month)}</small><strong>{money(sum(inMonth))}</strong><span>{plural(inMonth.length, "payment", "payments")}</span></div>
          <div className="kpi"><small>Average payment</small><strong>{inMonth.length ? money(Math.round(sum(inMonth) / inMonth.length)) : money(0)}</strong><span>in {monthName(month)}</span></div>
        </section>

        <p className="note crosslink">Money you are still waiting for is on the <a href="/dashboard/invoices?tab=unpaid">Invoices</a> page.</p>

        <form className="invfind payfilter" action="/dashboard/payments" method="get">
          <select className="input" name="month" defaultValue={month} aria-label="Month">{months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}</select>
          <select className="input" name="method" defaultValue={method} aria-label="How it was paid">
            <option value="">Any method</option>{Object.entries(METHODS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <button className="btn" type="submit">Show</button>
        </form>

        {split.length > 0 && (
          <section className="panel">
            <header><span>How {monthName(month)} was paid</span><span className="note">{money(sum(inMonth))} in total</span></header>
            <div className="pbody">
              {split.map((x) => (
                <div className="paysplit" key={x.m}>
                  <span>{METHODS[x.m]}</span>
                  <span className="bar" aria-hidden><i style={{ width: `${Math.max(3, Math.round((x.total / top) * 100))}%` }} /></span>
                  <b>{money(x.total)}</b><span className="note">{plural(x.n, "payment", "payments")}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="panel">
          {listed.length === 0 ? (
            <div className="empty">
              <h3>{all.length === 0 ? "No payments yet" : "Nothing here"}</h3>
              <p>{all.length === 0 ? "When you record a payment on an invoice, it appears here." : `No payments in ${monthName(month)}${method ? ` by ${METHODS[method].toLowerCase()}` : ""}.`}</p>
              {all.length === 0 && <p><a className="btn" href="/dashboard/invoices">Go to Invoices</a></p>}
            </div>
          ) : (
            <>
            {listed.length > drawn.length && <p className="note crosslink inbox">Showing the latest {drawn.length} of {listed.length} payments this month. The totals count all of them, and Download CSV has every one.</p>}
            <table className="tbl invlist ptable t-pay">
              <thead><tr><th>Date</th><th>Customer</th><th>Invoice</th><th>Receipt</th><th>Method</th><th>Reference</th><th>Proof</th><th className="r">Amount</th></tr></thead>
              <tbody>
                {drawn.map((p) => (
                  <tr key={p.id} className={live(p) ? undefined : "reversed"}>
                    <td className="soft">{day(p.paid_on)}{live(p) && enteredLate(p, hub.workspace!.timezone) && <div><span className="tag amber" title={`Recorded on ${new Date(p.recorded_at).toLocaleDateString("en-SG", { day: "numeric", month: "short", year: "numeric", timeZone: hub.workspace!.timezone })}, well after the day it was paid`}>Entered late</span></div>}</td>
                    <td><div className="who"><span className="av">{initials(p.customer_name)}</span><b>{p.customer_name}</b></div></td>
                    <td><a className="invno" href={`/dashboard/invoices/${p.invoice_id}`}>{p.number}</a></td>
                    <td>{live(p) ? <a href={`/dashboard/invoices/${p.invoice_id}?view=receipt`}>{p.receipt_number ?? "–"}</a> : <><span className="tag red">Reversed</span><div className="sub" title={p.reversed_note || undefined}>{p.reversed_reason ? REASONS[p.reversed_reason] ?? p.reversed_reason : ""}</div></>}</td>
                    <td><span className="tag">{METHODS[p.payment_method] ?? "–"}</span></td>
                    <td>{p.reference || <span className="soft">–</span>}</td>
                    <td>{p.proofs.length ? <span className="proof-links">{p.proofs.map((x, n) => proofs.get(x.path) ? <a key={x.path} href={proofs.get(x.path)} target="_blank" rel="noreferrer">{p.proofs.length > 1 ? `File ${n + 1}` : "View"}</a> : null)}</span> : <span className="soft">–</span>}</td>
                    <td className={`r amt${live(p) ? "" : " struck"}`}>{money(p.total_cents)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={7} className="r"><b>Total received, {plural(shown.length, "payment", "payments")}</b>{reversedCount > 0 && <span className="note"> ({reversedCount} reversed not counted)</span>}</td><td className="r amt">{money(sum(shown))}</td></tr></tfoot>
            </table>
            </>
          )}
        </section>
        {refundsAll.length > 0 && (
          <section className="panel" aria-label="Refunds">
            <header><span>Refunds in this month</span><span className="note">{money(refundedSum)} given back · {money(sum(shown) - refundedSum)} kept after refunds</span></header>
            <table className="tbl invlist ptable t-ref">
              <thead><tr><th>Date</th><th>Customer</th><th>Invoice</th><th>Method</th><th>Why</th><th className="r">Amount</th></tr></thead>
              <tbody>
                {refundsAll.slice(0, 300).map((r) => (
                  <tr key={r.id} className={liveRefund(r) ? undefined : "reversed"}>
                    <td className="soft">{day(r.refunded_on)}</td>
                    <td><b>{r.customer_name}</b></td>
                    <td><a className="invno" href={`/dashboard/invoices/${r.invoice_id}`}>{r.number}</a></td>
                    <td><span className="tag">{METHODS[r.method] ?? "–"}</span></td>
                    <td>{REFUND_REASONS[r.reason] ?? r.reason}{liveRefund(r) ? null : <> <span className="tag red">Reversed</span></>}</td>
                    <td className={`r amt${liveRefund(r) ? "" : " struck"}`}>{money(r.amount_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </Shell>
  );
}
