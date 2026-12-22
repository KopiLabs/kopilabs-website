// The invoice or receipt as shown on a page: used by the dashboard and by the customer's private link, so both always look the same.
import { money } from "@/lib/money";
import { METHODS, longDay, type DocData } from "@/lib/invoice-data";
import { PayQr } from "./PayQr";

export function InvoiceDoc({ d, isReceipt, label, tone }: { d: DocData; isReceipt: boolean; label: string; tone: string }) {
  return (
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
            ? <><span className="note">{d.balance > 0 ? "Last payment" : "Paid on"}</span><p>{(d.paidOn ?? d.payments[d.payments.length - 1]?.paidOn) ? longDay((d.paidOn ?? d.payments[d.payments.length - 1]?.paidOn) as string) : ""}</p></>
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
          {isReceipt ? (
            <>
              <tr><td colSpan={3} className="r">Invoice total</td><td className="r">{money(d.total)}</td></tr>
              {d.payments.map((p, n) => (
                <tr key={n} className="paid-line"><td colSpan={3} className="r">Received {longDay(p.paidOn)} by {METHODS[p.method] ?? p.method}{p.reference ? ` (${p.reference})` : ""}</td><td className="r">{money(p.amount)}</td></tr>
              ))}
              <tr><td colSpan={3} className="r"><b>Total received</b></td><td className="r"><b>{money(d.paid)}</b></td></tr>
              {d.balance > 0 && <tr><td colSpan={3} className="r"><b>Balance due</b></td><td className="r"><b>{money(d.balance)}</b></td></tr>}
            </>
          ) : (
            <>
              <tr><td colSpan={3} className="r"><b>Total</b></td><td className="r"><b>{money(d.total)}</b></td></tr>
              {d.status === "unpaid" && d.paid > 0 && <tr className="paid-line"><td colSpan={3} className="r">Paid so far</td><td className="r">-{money(d.paid)}</td></tr>}
              {d.status === "unpaid" && <tr><td colSpan={3} className="r"><b>{d.paid > 0 ? "Balance due" : "Amount due"}</b></td><td className="r"><b>{money(d.balance)}</b></td></tr>}
              {d.status === "paid" && <tr className="paid-line"><td colSpan={3} className="r">Paid in full</td><td className="r">{money(0)}</td></tr>}
              {d.refunded > 0 && <tr className="paid-line"><td colSpan={3} className="r">Refunded to the customer</td><td className="r">{money(d.refunded)}</td></tr>}
            </>
          )}
        </tfoot>
      </table>
      {!isReceipt && d.plan.length > 0 && (
        <div className="planbox">
          <span className="note">Payment plan</span>
          <table className="tbl plantbl">
            <thead><tr><th>Payment</th><th>Due</th><th className="r">Amount</th><th className="r">Status</th></tr></thead>
            <tbody>
              {d.plan.map((s) => (
                <tr key={s.seq}>
                  <td>{s.seq} of {s.of}</td><td>{longDay(s.dueOn)}</td><td className="r">{money(s.amount)}</td>
                  <td className="r">{s.state === "paid" ? <span className="tag teal">Paid</span> : s.state === "overdue" ? <span className="tag red">Overdue{s.covered > 0 ? `, ${money(s.amount - s.covered)} left` : ""}</span> : s.state === "part" ? <span className="tag amber">{money(s.amount - s.covered)} left</span> : <span className="soft">Due</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {d.notes && <div><span className="note">Note</span><p className="invnote">{d.notes}</p></div>}
      {!isReceipt && d.status === "unpaid" && (d.payQr || d.payHow) && (
        <div className="paybox">
          {d.payQr && <PayQr rows={d.payQr} label={`PayNow QR code for ${money(d.balance)}`} />}
          <div>
            <span className="note">How to pay</span>
            {d.payQr && <p><b>Scan with any banking app to pay {money(d.balance)} by PayNow.</b><br />The amount and invoice number are filled in for you.</p>}
            {d.payHow && <p className="invnote">{d.payHow}</p>}
          </div>
        </div>
      )}
      {d.terms && <div><span className="note">Terms</span><p className="invnote">{d.terms}</p></div>}
      {d.closing && <footer><p>{d.closing}</p></footer>}
    </article>
  );
}
