import { notFound, redirect } from "next/navigation";
import { getHub, vocab } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { money } from "@/lib/money";
import { METHODS, loadDoc, longDay } from "@/lib/invoice-data";
import { live, loadInvoicePayments } from "@/lib/payments";
import { Shell } from "../../Shell";
import { Flash } from "../../Flash";
import Confirm from "../../Confirm";
import { setInvoiceStatus } from "../../invoice-actions";
import { PrintButton } from "./PrintButton";
import { PayQr } from "./PayQr";

export const dynamic = "force-dynamic";

const FLASH: Record<string, [string, boolean]> = {
  made: ["Invoice created.", true], paid: ["Payment recorded. The receipt is ready.", true], unpaid: ["Marked as unpaid.", true], void: ["Invoice voided.", true],
  method: ["Choose how it was paid.", false], paid_on: ["The payment date must be between the invoice date and today.", false], failed: ["That change was not allowed.", false],
};
const STATUS: Record<string, [string, string]> = { unpaid: ["Unpaid", "amber"], paid: ["Paid", "teal"], void: ["Void", ""] };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string; view?: string }> }) {
  const [{ id }, { m, view }] = await Promise.all([params, searchParams]);
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) redirect("/dashboard");
  if (!UUID.test(id)) notFound();
  const w = hub.workspace, v = vocab(w);
  const db = await supabaseServer();
  const invoice = await loadDoc(db, w.id, id, "invoice");
  if (!invoice) notFound();
  const history = await loadInvoicePayments(db, w.id, id);
  const receipt = view === "receipt" && invoice.status === "paid" ? await loadDoc(db, w.id, id, "receipt") : null;
  const d = receipt ?? invoice, isReceipt = !!receipt;
  const [label, tone] = isReceipt ? STATUS.paid : STATUS[d.status] ?? [d.status, ""];
  const flash = m ? FLASH[m] : undefined;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Singapore" });
  const hidden = (status: string) => <><input type="hidden" name="id" value={d.id} /><input type="hidden" name="status" value={status} /></>;
  const base = `/dashboard/invoices/${d.id}`;

  return (
    <Shell hub={hub} v={v} active="invoices">
      <div className="top"><a className="crumb" href="/dashboard/invoices">Invoices</a><span className="crumb-sep" aria-hidden>›</span><h1>{d.number}</h1>
        <div className="add">
          {invoice.status === "unpaid" && <a className="btn primary" href="#record">Record payment</a>}
          {invoice.status === "paid" && (
            <Confirm trigger="Undo payment" triggerClass="btn" title={`Undo the payment on ${invoice.number}?`}>
              <p className="note">Use this only if it was recorded by mistake. The invoice goes back to unpaid. Its receipt number is kept for when it is paid again.</p>
              <form action={setInvoiceStatus}>{hidden("unpaid")}<button className="btn danger" type="submit">Yes, undo the payment</button></form>
            </Confirm>
          )}
          {invoice.status === "unpaid" && (
            <Confirm trigger="Void" triggerClass="btn danger" title={`Void ${invoice.number}?`}>
              <p className="note">A voided invoice cannot be used again. Its number stays in your records. To bill the customer, create a new invoice.</p>
              <form action={setInvoiceStatus}>{hidden("void")}<button className="btn danger" type="submit">Yes, void it</button></form>
            </Confirm>
          )}
          <a className="btn" href={`${base}/pdf${isReceipt ? "?type=receipt" : ""}`}>Download PDF</a>
          <PrintButton />
        </div>
      </div>
      <div className="content">
        {flash && <Flash key={m} text={flash[0]} ok={flash[1]} />}
        {invoice.status === "unpaid" && (
          <section className="panel recordpay" id="record" aria-label="Record payment">
            <div className="rp-text">
              <h2>Has {invoice.customer.name} paid?</h2>
              <p>Record the payment here. The invoice is marked paid, the receipt is created and the payment appears on the Payments page.</p>
              <p className="rp-due">Amount due <b>{money(invoice.total)}</b></p>
            </div>
            <form action={setInvoiceStatus} className="rp-form">
              {hidden("paid")}
              <fieldset className="methodpick">
                <legend>How was it paid?</legend>
                {Object.entries(METHODS).map(([k, n], idx) => (
                  <label key={k}><input type="radio" name="method" value={k} defaultChecked={idx === 0} /><span>{n}</span></label>
                ))}
              </fieldset>
              <label className="rp-date">Date paid<input className="input" type="date" name="paid_on" defaultValue={today} min={invoice.issuedOn} max={today} /></label>
              <button className="btn primary big" type="submit">Record payment of {money(invoice.total)}</button>
            </form>
          </section>
        )}
        {invoice.status === "paid" && (
          <nav className="invtabs" aria-label="Document">
            <a className={!isReceipt ? "on" : ""} href={base}>Invoice {invoice.invoiceNumber}</a>
            <a className={isReceipt ? "on" : ""} href={`${base}?view=receipt`}>Receipt {invoice.receiptNumber}</a>
          </nav>
        )}
        <article className="invoice">
          <header>
            <div>
              <h2>{d.business.name}</h2>
              {d.business.address && <p>{d.business.address}</p>}
              {d.business.phone && <p>{d.business.phone}</p>}
              {d.business.email && <p>{d.business.email}</p>}
              {d.business.uen && <p>UEN {d.business.uen}</p>}
            </div>
            <div className="r">
              <h2>{isReceipt ? "Receipt" : "Invoice"}</h2>
              <p><b>{d.number}</b></p>
              <p><span className={`tag ${tone}`}>{label}</span></p>
              {isReceipt && <p className="note">For invoice {d.invoiceNumber}</p>}
            </div>
          </header>
          <div className="invmeta">
            <div>
              <span className="note">Billed to</span>
              <p><b>{d.customer.name}</b></p>
              {d.customer.address && <p className="invnote">{d.customer.address}</p>}
              {d.customer.phone && <p>{d.customer.phone}</p>}
              {d.customer.email && <p>{d.customer.email}</p>}
            </div>
            <div>
              <span className="note">Issued</span><p>{longDay(d.issuedOn)}</p>
              {isReceipt
                ? <><span className="note">Paid on</span><p>{d.paidOn ? longDay(d.paidOn) : ""}</p></>
                : <><span className="note">Due</span><p>{d.dueOn ? longDay(d.dueOn) : "On receipt"}</p></>}
            </div>
            <div>
              {d.reference && <><span className="note">Reference</span><p>{d.reference}</p></>}
              {isReceipt && d.method && <><span className="note">Paid by</span><p>{METHODS[d.method] ?? d.method}</p></>}
              {!isReceipt && d.status === "paid" && d.paidOn && <><span className="note">Paid on</span><p>{longDay(d.paidOn)}</p></>}
            </div>
          </div>
          <table className="tbl">
            <thead><tr><th>Description</th><th className="r">Quantity</th><th className="r">Price</th><th className="r">Amount</th></tr></thead>
            <tbody>
              {d.items.map((it, n) => (
                <tr key={n}><td>{it.description}</td><td className="r">{it.quantity}</td><td className="r">{money(it.unit_price_cents)}</td><td className="r">{money(it.quantity * it.unit_price_cents)}</td></tr>
              ))}
            </tbody>
            <tfoot>
              {d.discount > 0 && <tr><td colSpan={3} className="r">Subtotal</td><td className="r">{money(d.subtotal)}</td></tr>}
              {d.discount > 0 && <tr><td colSpan={3} className="r">Discount</td><td className="r">-{money(d.discount)}</td></tr>}
              <tr><td colSpan={3} className="r"><b>{isReceipt ? "Amount received" : "Total"}</b></td><td className="r"><b>{money(d.total)}</b></td></tr>
              {!isReceipt && d.status === "unpaid" && <tr><td colSpan={3} className="r"><b>Amount due</b></td><td className="r"><b>{money(d.total)}</b></td></tr>}
              {!isReceipt && d.status === "paid" && <tr className="paid-line"><td colSpan={3} className="r">Paid in full</td><td className="r">{money(0)}</td></tr>}
            </tfoot>
          </table>
          {d.notes && <div><span className="note">Note</span><p className="invnote">{d.notes}</p></div>}
          {!isReceipt && d.status === "unpaid" && (d.payQr || d.payHow) && (
            <div className="paybox">
              {d.payQr && <PayQr rows={d.payQr} label={`PayNow QR code for ${money(d.total)}`} />}
              <div>
                <span className="note">How to pay</span>
                {d.payQr && <p><b>Scan with any banking app to pay {money(d.total)} by PayNow.</b><br />The amount and invoice number are filled in for you.</p>}
                {d.payHow && <p className="invnote">{d.payHow}</p>}
              </div>
            </div>
          )}
          {d.terms && <div><span className="note">Terms</span><p className="invnote">{d.terms}</p></div>}
          {d.closing && <footer><p>{d.closing}</p></footer>}
        </article>
        {!isReceipt && (
          <section className="panel payhist" aria-label="Payment history">
            <header><span>Payments on this invoice</span><span className="note">{history.some(live) ? "Paid in full" : invoice.status === "void" ? "Void" : "Nothing received yet"}</span></header>
            {history.length === 0 ? (
              <div className="empty small"><p>No payment has been recorded. When one is, it stays here for good, even if it is later undone.</p></div>
            ) : (
              <table className="tbl">
                <thead><tr><th>Paid on</th><th>Method</th><th className="r">Amount</th><th>Recorded</th><th>Status</th></tr></thead>
                <tbody>
                  {history.map((p) => (
                    <tr key={p.id} className={live(p) ? undefined : "reversed"}>
                      <td>{longDay(p.paid_on)}</td>
                      <td>{METHODS[p.payment_method] ?? p.payment_method}</td>
                      <td className={`r amt${live(p) ? "" : " struck"}`}>{money(p.total_cents)}</td>
                      <td className="soft">{new Date(p.recorded_at).toLocaleString("en-SG", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: w.timezone })}{p.recorded_by ? ` by ${p.recorded_by}` : ""}</td>
                      <td>{live(p) ? <span className="tag teal">Received</span> : <span className="tag red" title={p.reversed_by ? `Undone by ${p.reversed_by}` : undefined}>Reversed {p.reversed_at ? new Date(p.reversed_at).toLocaleDateString("en-SG", { day: "numeric", month: "short", timeZone: w.timezone }) : ""}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="note payfoot">See all money received on the <a href="/dashboard/payments">Payments</a> page.</p>
          </section>
        )}
      </div>
    </Shell>
  );
}
