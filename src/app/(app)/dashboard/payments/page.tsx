import { redirect } from "next/navigation";
import { getHub, vocab } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { money } from "@/lib/money";
import { METHODS } from "@/lib/invoice-data";
import { isMonth, loadPayments, weekStart } from "@/lib/payments";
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
  const all = await loadPayments(await supabaseServer(), hub.workspace.id);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Singapore" });
  const thisMonth = today.slice(0, 7);
  const month = isMonth(q.month) ? q.month : thisMonth;
  const method = q.method && METHODS[q.method] ? q.method : "";
  const sum = (rs: { total_cents: number }[]) => rs.reduce((s, r) => s + r.total_cents, 0);

  const months = [...new Set([thisMonth, month, ...all.map((p) => p.paid_on.slice(0, 7))])].sort().reverse();
  const inMonth = all.filter((p) => p.paid_on.startsWith(month));
  const shown = inMonth.filter((p) => !method || p.payment_method === method);
  const monday = weekStart(today);
  const todays = all.filter((p) => p.paid_on === today), week = all.filter((p) => p.paid_on >= monday && p.paid_on <= today);
  const split = Object.keys(METHODS).map((m) => ({ m, total: sum(inMonth.filter((p) => p.payment_method === m)), n: inMonth.filter((p) => p.payment_method === m).length })).filter((x) => x.n > 0).sort((a, b) => b.total - a.total);
  const top = Math.max(1, ...split.map((x) => x.total));
  const exportHref = `/dashboard/payments/export?month=${month}${method ? `&method=${method}` : ""}`;

  return (
    <Shell hub={hub} v={v} active="payments">
      <div className="top"><h1>Payments <span className="count">{all.length}</span></h1><div className="add"><a className="btn" href={exportHref}>Download CSV</a></div></div>
      <div className="content">
        <section className="kpis" aria-label="Money received">
          <div className="kpi"><small>Received today</small><strong>{money(sum(todays))}</strong><span>{plural(todays.length, "payment", "payments")}</span></div>
          <div className="kpi"><small>This week</small><strong>{money(sum(week))}</strong><span>{plural(week.length, "payment", "payments")} since Monday</span></div>
          <div className="kpi"><small>{monthName(month)}</small><strong>{money(sum(inMonth))}</strong><span>{plural(inMonth.length, "payment", "payments")}</span></div>
          <div className="kpi"><small>Average payment</small><strong>{inMonth.length ? money(Math.round(sum(inMonth) / inMonth.length)) : money(0)}</strong><span>in {monthName(month)}</span></div>
        </section>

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
          {shown.length === 0 ? (
            <div className="empty">
              <h3>{all.length === 0 ? "No payments yet" : "Nothing here"}</h3>
              <p>{all.length === 0 ? "When you record a payment on an invoice, it appears here." : `No payments in ${monthName(month)}${method ? ` by ${METHODS[method].toLowerCase()}` : ""}.`}</p>
              {all.length === 0 && <p><a className="btn" href="/dashboard/invoices">Go to Invoices</a></p>}
            </div>
          ) : (
            <table className="tbl invlist">
              <thead><tr><th>Date</th><th>Customer</th><th>Invoice</th><th>Receipt</th><th>Method</th><th className="r">Amount</th></tr></thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.id}>
                    <td className="soft">{day(p.paid_on)}</td>
                    <td><div className="who"><span className="av">{initials(p.customer_name)}</span><b>{p.customer_name}</b></div></td>
                    <td><a className="invno" href={`/dashboard/invoices/${p.id}`}>{p.number}</a></td>
                    <td><a href={`/dashboard/invoices/${p.id}?view=receipt`}>{p.receipt_number ?? "–"}</a></td>
                    <td><span className="tag">{METHODS[p.payment_method ?? ""] ?? "–"}</span></td>
                    <td className="r amt">{money(p.total_cents)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={5} className="r"><b>Total, {plural(shown.length, "payment", "payments")}</b></td><td className="r amt">{money(sum(shown))}</td></tr></tfoot>
            </table>
          )}
        </section>
      </div>
    </Shell>
  );
}
