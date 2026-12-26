"use client";
// The "Has this customer paid?" form. A client component only so the reference label follows the chosen method.
import { useRef, useState } from "react";
import { setInvoiceStatus } from "../../invoice-actions";
import { Icon } from "../../customers/[id]/icons";
import { Submit } from "../../../Busy";

const REFERENCE: Record<string, [string, string, string]> = {
  cash: ["Receipt number (optional)", "The number on the paper receipt you gave them", "Photo of the paper receipt (optional)"],
  paynow: ["Transaction reference (optional)", "From the PayNow confirmation", "Screenshot of the payment (optional)"],
  bank_transfer: ["Transaction reference (optional)", "From the bank transfer", "Screenshot or slip (optional)"],
  card: ["Approval or receipt code (optional)", "From the card terminal", "Photo of the slip (optional)"],
  cheque: ["Cheque number (optional)", "The number on the cheque", "Photo of the cheque (optional)"],
  other: ["Reference (optional)", "Anything that identifies this payment", "Proof of payment (optional)"],
};

const MAX_FILES = 5;
const size = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

type Next = { seq: number; of: number; due: string; left: number };
export function RecordPayment({ id, total, balance, paid, next, today, issuedOn, methods, customer }: { id: string; total: string; balance: number; paid: string; next: Next | null; today: string; issuedOn: string; methods: [string, string][]; customer: string }) {
  const owed = (balance / 100).toFixed(2);
  const due = next ? Math.min(next.left, balance) : balance; // with a payment plan the form starts at what is due next, not the whole balance
  const [amount, setAmount] = useState((due / 100).toFixed(2));
  const typed = Math.round(Number(amount.replace(/[$,\s]/g, "")) * 100);
  const isPart = Number.isFinite(typed) && typed > 0 && typed < balance;
  const partly = paid !== "$0.00";
  const [method, setMethod] = useState(methods[0]?.[0] ?? "paynow");
  const [files, setFiles] = useState<File[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const [refLabel, refHint, proofLabel] = REFERENCE[method] ?? REFERENCE.other;
  // The browser keeps one list per file input, so the chosen files are kept here and written back to the input after every change.
  const keep = (list: File[]) => {
    const dt = new DataTransfer();
    list.forEach((f) => dt.items.add(f));
    if (input.current) input.current.files = dt.files;
    setFiles(list);
  };
  const add = (picked: File[]) => keep([...files, ...picked.filter((p) => !files.some((f) => f.name === p.name && f.size === p.size))].slice(0, MAX_FILES));
  return (
    <section className="panel recordpay" id="record" aria-label="Record payment">
      <div className="rp-text">
        <h2>Has {customer} paid?</h2>
        <p>Record the payment here. It appears on the Payments page and the receipt is created. If they pay in parts, enter the amount received now and record the rest when it comes.</p>
        {next && <p className="rp-due">Payment {next.seq} of {next.of} · <b>${(due / 100).toFixed(2)}</b> due {next.due}</p>}
        <p className="rp-due">{partly ? <>Paid so far <b>{paid}</b> · Balance due <b>${owed}</b></> : <>Amount due <b>{total}</b></>}</p>
      </div>
      <form action={setInvoiceStatus} className="rp-form">
        <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value="paid" />
        <fieldset className="methodpick">
          <legend>How was it paid?</legend>
          {methods.map(([k, n]) => (
            <label key={k}><input type="radio" name="method" value={k} checked={method === k} onChange={() => setMethod(k)} /><span>{n}</span></label>
          ))}
        </fieldset>
        <div className="rp-amount">
          <label className="rp-date">Amount received<input className="input" name="amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoComplete="off" /></label>
          <span className="note">{typed === balance ? "The full balance." : next && typed === due ? `Payment ${next.seq} of ${next.of}.` : isPart ? "A part payment. The invoice stays open for the balance." : "Enter an amount up to the balance."}{next && typed !== balance && <> <button type="button" className="linklike" onClick={() => setAmount(owed)}>Pay the full balance instead</button></>}</span>
        </div>
        <div className="rp-row">
          <label className="rp-date">Date paid<input className="input" type="date" name="paid_on" defaultValue={today} min={issuedOn} max={today} /></label>
          <label className="rp-date">{refLabel}<input className="input" name="reference" maxLength={100} placeholder={refHint} autoComplete="off" /></label>
        </div>
        <div className="rp-proof">
          <span className="lbl">{proofLabel}</span>
          <input ref={input} id="proof-input" className="rp-input" type="file" name="proof" multiple accept="application/pdf,image/png,image/jpeg" onChange={(e) => add(Array.from(e.target.files ?? []))} />
          {files.length > 0 && (
            <ul className="rp-files">
              {files.map((f, n) => (
                <li key={`${f.name}-${f.size}`} className="drop has rp-file">
                  <span className="drop-ico"><Icon name="upload" /></span>
                  <span className="drop-text"><b>{f.name}</b><small>{size(f.size)}</small></span>
                  <button type="button" className="drop-remove" aria-label={`Remove ${f.name}`} onClick={() => keep(files.filter((_, k) => k !== n))}><Icon name="x" /><span>Remove</span></button>
                </li>
              ))}
            </ul>
          )}
          {files.length < MAX_FILES && (
            <label className="drop" htmlFor="proof-input">
              <span className="drop-ico"><Icon name="upload" /></span>
              <span className="drop-text">
                <b>{files.length ? "Add another file" : "Choose files"}</b>
                <small>PNG, JPG or PDF, up to 5 MB each. Up to {MAX_FILES} files.</small>
              </span>
            </label>
          )}
          <span className="note">Kept with the payment for your records. Only the owner and admin can see it.</span>
        </div>
        <Submit className="btn primary big">{next && typed === due && isPart ? `Record payment ${next.seq} of ${next.of}: $${(typed / 100).toFixed(2)}` : isPart ? `Record part payment of $${(typed / 100).toFixed(2)}` : `Record payment of $${(Number.isFinite(typed) ? typed / 100 : balance / 100).toFixed(2)}`}</Submit>
      </form>
    </section>
  );
}
