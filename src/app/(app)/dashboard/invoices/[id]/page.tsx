import { notFound, redirect } from "next/navigation";
import { getHub, vocab, ymdIn } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { money } from "@/lib/money";
import { METHODS, loadDoc, longDay, statusLabel } from "@/lib/invoice-data";
import { REASONS, REFUND_REASONS, enteredLate, live, liveRefund, loadInvoicePayments, loadInvoiceRefunds, proofLinks } from "@/lib/payments";
import { RecordPayment } from "./RecordPayment";
import { Shell } from "../../Shell";
import { Flash } from "../../Flash";
import Confirm from "../../Confirm";
import { recordRefund, reversePayment, reverseRefund, setInvoicePlan, setInvoiceStatus } from "../../invoice-actions";
import { PrintButton } from "./PrintButton";
import { PayQr } from "./PayQr";

export const dynamic = "force-dynamic";

const FLASH: Record<string, [string, boolean]> = {
  made: ["Invoice created.", true], paid: ["Payment recorded. The receipt is ready.", true], part: ["Payment recorded. The invoice is partly paid.", true], plan: ["Payment plan saved.", true], plan_removed: ["Payment plan removed.", true], months: ["Choose between 2 and 24 monthly payments, and make sure the total is large enough to split.", false], first_due: ["The first payment cannot be due before the invoice date.", false], plan_locked: ["The plan cannot be changed once a payment has been recorded.", false], undone: ["Payment undone.", true], unpaid: ["Marked as unpaid.", true], void: ["Invoice voided.", true],
  method: ["Choose how it was paid.", false], refunded: ["Refund recorded. It is kept in the history below.", true], refund_undone: ["The refund was reversed and stays in the history.", true], refund_amount: ["Enter an amount above $0 and no more than the money received, after earlier refunds.", false], refund_reason: ["Say why the refund is being made.", false], refund_none: ["There is no money received to refund on this invoice.", false],
  amount: ["Enter an amount above $0 and no more than the balance due. If the customer paid more than the invoice, record only the balance here and keep the extra to return or credit to them.", false], duplicate: ["This looks like a payment that was already recorded. Check the payment history before recording it again.", false], reason: ["Say why the payment is being undone.", false], note: ["Add a short note explaining why.", false], has_payments: ["Undo the payments before voiding this invoice.", false], used: ["Some lessons from this invoice are already used, so its payment cannot be undone.", false], reference: ["That reference is too long (100 characters at most).", false], proof: ["That file does not belong to this invoice.", false],
  proof_type: ["Attach PNG, JPG or PDF files only.", false], proof_big: ["A file is over 5 MB. Choose a smaller one.", false], proof_many: ["Attach up to 5 files.", false], proof_failed: ["The file could not be uploaded, so nothing was recorded. Try again.", false], paid_on: ["The payment date must be between the invoice date and today.", false], failed: ["That change was not allowed.", false],
};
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
  const refunds = await loadInvoiceRefunds(db, w.id, id);
  const proofs = await proofLinks(db, history);
  const receipt = view === "receipt" && invoice.paid > 0 ? await loadDoc(db, w.id, id, "receipt") : null;
  const d = receipt ?? invoice, isReceipt = !!receipt;
  const [label, tone] = isReceipt ? (d.balance > 0 ? ["Part payment", "amber"] : ["Paid", "teal"]) : statusLabel(d.status, d.paid, d.refunded);
  const flash = m ? FLASH[m] : undefined;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Singapore" });
  const hidden = (status: string) => <><input type="hidden" name="id" value={d.id} /><input type="hidden" name="status" value={status} /></>;
  const base = `/dashboard/invoices/${d.id}`;

  return (
    <Shell hub={hub} v={v} active="invoices">
      <div className="top"><a className="crumb" href="/dashboard/invoices">Invoices</a><span className="crumb-sep" aria-hidden>›</span><h1>{d.number}</h1>
        <div className="add">
          {invoice.status === "unpaid" && <a className="btn primary" href="#record">Record payment</a>}
          {(invoice.status === "unpaid" || invoice.status === "paid") && invoice.paid === invoice.refunded && (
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
        {invoice.paid > 0 && invoice.receiptNumber && (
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
        {invoice.status === "unpaid" && (
          <RecordPayment id={d.id} total={money(invoice.total)} balance={invoice.balance} paid={money(invoice.paid)} next={invoice.next ? { seq: invoice.next.seq, of: invoice.next.of, due: longDay(invoice.next.dueOn), left: invoice.next.amount - invoice.next.covered } : null} today={today} issuedOn={invoice.issuedOn} customer={invoice.customer.name} methods={Object.entries(METHODS)} />
        )}
        {invoice.status === "unpaid" && invoice.paid === 0 && (
          <details className="panel planform">
            <summary>{invoice.plan.length ? "Change or remove the monthly payment plan" : "Customer wants to pay monthly? Set up a payment plan"}</summary>
            <form action={setInvoicePlan} className="planrow">
              <input type="hidden" name="id" value={d.id} />
              <label>Split into<select className="input" name="months" defaultValue={invoice.plan.length || 3}>
                {[2, 3, 4, 5, 6, 8, 10, 12, 18, 24].map((n) => <option key={n} value={n}>{n} monthly payments</option>)}
                {invoice.plan.length > 0 && <option value="1">No plan (pay in one go)</option>}
              </select></label>
              <label>First payment due<input className="input" type="date" name="first_due" defaultValue={invoice.plan[0]?.dueOn ?? today} min={invoice.issuedOn} /></label>
              <button className="btn" type="submit">Save plan</button>
            </form>
            <p className="note">The total is split equally, one payment a month on the same day. You record each payment as it arrives, and the invoice follows the plan. The plan is locked once the first payment is recorded.</p>
          </details>
        )}
        {!isReceipt && (
          <section className="panel payhist" aria-label="Payment history">
            <header><span>Payments on this invoice</span><span className="note">{invoice.status === "paid" ? "Paid in full" : invoice.status === "void" ? "Void" : invoice.paid > 0 ? `${money(invoice.paid)} of ${money(invoice.total)} received` : "Nothing received yet"}</span></header>
            {history.length === 0 ? (
              <div className="empty small"><p>No payment has been recorded. When one is, it stays here for good, even if it is later undone.</p></div>
            ) : (
              <table className="tbl">
                <thead><tr><th>Paid on</th><th>Method</th><th>Reference</th><th className="r">Amount</th><th>Recorded</th><th>Proof</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  {history.map((p) => (
                    <tr key={p.id} className={live(p) ? undefined : "reversed"}>
                      <td>{longDay(p.paid_on)}{live(p) && enteredLate(p, w.timezone) && <div><span className="tag amber" title="Recorded well after the day it was paid">Entered late</span></div>}</td>
                      <td>{METHODS[p.payment_method] ?? p.payment_method}</td>
                      <td>{p.reference || <span className="soft">–</span>}</td>
                      <td className={`r amt${live(p) ? "" : " struck"}`}>{money(p.total_cents)}</td>
                      <td className="soft">{new Date(p.recorded_at).toLocaleString("en-SG", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: w.timezone })}{p.recorded_by ? ` by ${p.recorded_by}` : ""}</td>
                      <td>{p.proofs.length ? <span className="proof-links">{p.proofs.map((x, n) => proofs.get(x.path) ? <a key={x.path} href={proofs.get(x.path)} target="_blank" rel="noreferrer">{p.proofs.length > 1 ? `File ${n + 1}` : "View file"}</a> : null)}</span> : <span className="soft">–</span>}</td>
                      <td>{live(p) ? <span className="tag teal">Received</span> : <span className="tag red" title={`${p.reversed_by ? `Undone by ${p.reversed_by}. ` : ""}${p.reversed_reason ? REASONS[p.reversed_reason] ?? "" : ""}${p.reversed_note ? `: ${p.reversed_note}` : ""}`}>Reversed {p.reversed_at ? new Date(p.reversed_at).toLocaleDateString("en-SG", { day: "numeric", month: "short", timeZone: w.timezone }) : ""}</span>}{!live(p) && p.reversed_reason && <div className="sub">{REASONS[p.reversed_reason] ?? p.reversed_reason}{p.reversed_note ? `: ${p.reversed_note}` : ""}</div>}</td>
                      <td className="r">{live(p) && invoice.status !== "void" && (
                        <Confirm trigger="Undo" triggerClass="btn sm" title={`Undo the ${money(p.total_cents)} payment?`}>
                          <p className="note">The payment stays in the history marked as reversed, with your reason and your name, and the balance goes back up.</p>
                          <form action={reversePayment} className="undoform"><input type="hidden" name="invoice" value={d.id} /><input type="hidden" name="payment" value={p.id} />
                            <label>Why is it being undone?<select className="input" name="reason" required defaultValue=""><option value="" disabled>Choose a reason</option>{Object.entries(REASONS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
                            <label>Note (needed for Other)<input className="input" name="note" maxLength={200} autoComplete="off" /></label>
                            <button className="btn danger" type="submit">Yes, undo this payment</button></form>
                        </Confirm>
                      )}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="note payfoot">See all money received on the <a href="/dashboard/payments">Payments</a> page.</p>
          </section>
        )}
        {!isReceipt && (invoice.paid > 0 || refunds.length > 0) && (
          <section className="panel payhist" aria-label="Refunds">
            <header><span>Refunds</span><span className="note">{invoice.refunded > 0 ? `${money(invoice.refunded)} refunded · ${money(invoice.paid - invoice.refunded)} kept` : "Nothing refunded"}</span></header>
            {refunds.length > 0 && (
              <table className="tbl">
                <thead><tr><th>Refunded on</th><th>Method</th><th>Why</th><th className="r">Amount</th><th>Recorded</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  {refunds.map((r) => (
                    <tr key={r.id} className={liveRefund(r) ? undefined : "reversed"}>
                      <td>{longDay(r.refunded_on)}</td>
                      <td>{METHODS[r.method] ?? r.method}{r.reference ? <div className="sub">{r.reference}</div> : null}</td>
                      <td>{REFUND_REASONS[r.reason] ?? r.reason}{r.note ? <div className="sub">{r.note}</div> : null}{r.removed_credits && <div className="sub">Unused lessons taken back</div>}</td>
                      <td className={`r amt${liveRefund(r) ? "" : " struck"}`}>{money(r.amount_cents)}</td>
                      <td className="soft">{new Date(r.recorded_at).toLocaleString("en-SG", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: w.timezone })}{r.recorded_by_email ? ` by ${r.recorded_by_email}` : ""}</td>
                      <td>{liveRefund(r) ? <span className="tag amber">Refunded</span> : <span className="tag red" title={`${r.reversed_by_email ? `Reversed by ${r.reversed_by_email}` : "Reversed"}${r.reversed_note ? `: ${r.reversed_note}` : ""}`}>Reversed</span>}</td>
                      <td className="r">{liveRefund(r) && invoice.status !== "void" && (
                        <Confirm trigger="Reverse" triggerClass="btn sm" title={`Reverse the ${money(r.amount_cents)} refund?`}>
                          <p className="note">Use this if the refund was entered by mistake or never sent. It stays in the history marked as reversed. Lessons it took back are put back.</p>
                          <form action={reverseRefund} className="undoform"><input type="hidden" name="invoice" value={d.id} /><input type="hidden" name="refund" value={r.id} />
                            <label>Note (required)<input className="input" name="note" required minLength={3} maxLength={200} autoComplete="off" /></label>
                            <button className="btn danger" type="submit">Yes, reverse this refund</button></form>
                        </Confirm>
                      )}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {invoice.status !== "void" && invoice.paid - invoice.refunded > 0 && (
              <div className="refundbox">
                <Confirm trigger="Refund money to the customer" triggerClass="btn" title="Refund money to the customer">
                  <p className="note">Up to {money(invoice.paid - invoice.refunded)} can be refunded. The original payment is never changed: the refund is recorded next to it, so both stay on the books.</p>
                  <form action={recordRefund} className="undoform"><input type="hidden" name="invoice" value={d.id} />
                    <label>Amount refunded<input className="input" name="amount" inputMode="decimal" required defaultValue={((invoice.paid - invoice.refunded) / 100).toFixed(2)} /></label>
                    <label>How it was refunded<select className="input" name="method" required defaultValue=""><option value="" disabled>Choose a method</option>{Object.entries(METHODS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
                    <label>Why<select className="input" name="reason" required defaultValue=""><option value="" disabled>Choose a reason</option>{Object.entries(REFUND_REASONS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
                    <label>Note (needed for Other)<input className="input" name="note" maxLength={200} autoComplete="off" /></label>
                    <label>Transaction reference (optional)<input className="input" name="reference" maxLength={100} autoComplete="off" /></label>
                    <label>Date refunded<input className="input" type="date" name="refunded_on" defaultValue={ymdIn(w.timezone, new Date())} min={invoice.issuedOn} max={ymdIn(w.timezone, new Date())} /></label>
                    <label className="check"><input type="checkbox" name="remove_credits" /> Also take back the lessons this customer has not used yet</label>
                    <button className="btn danger" type="submit">Record refund</button></form>
                </Confirm>
              </div>
            )}
          </section>
        )}
      </div>
    </Shell>
  );
}
