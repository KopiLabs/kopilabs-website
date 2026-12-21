"use client";
// The "Has this customer paid?" form. A client component only so the reference label follows the chosen method.
import { useRef, useState } from "react";
import { setInvoiceStatus } from "../../invoice-actions";
import { Icon } from "../../customers/[id]/icons";

const REFERENCE: Record<string, [string, string, string]> = {
  cash: ["Receipt number (optional)", "The number on the paper receipt you gave them", "Photo of the paper receipt (optional)"],
  paynow: ["Transaction reference (optional)", "From the PayNow confirmation", "Screenshot of the payment (optional)"],
  bank_transfer: ["Transaction reference (optional)", "From the bank transfer", "Screenshot or slip (optional)"],
  card: ["Approval or receipt code (optional)", "From the card terminal", "Photo of the slip (optional)"],
  cheque: ["Cheque number (optional)", "The number on the cheque", "Photo of the cheque (optional)"],
  other: ["Reference (optional)", "Anything that identifies this payment", "Proof of payment (optional)"],
};

export function RecordPayment({ id, total, today, issuedOn, methods, customer }: { id: string; total: string; today: string; issuedOn: string; methods: [string, string][]; customer: string }) {
  const [method, setMethod] = useState(methods[0]?.[0] ?? "paynow");
  const [file, setFile] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const [refLabel, refHint, proofLabel] = REFERENCE[method] ?? REFERENCE.other;
  return (
    <section className="panel recordpay" id="record" aria-label="Record payment">
      <div className="rp-text">
        <h2>Has {customer} paid?</h2>
        <p>Record the payment here. The invoice is marked paid, the receipt is created and the payment appears on the Payments page.</p>
        <p className="rp-due">Amount due <b>{total}</b></p>
      </div>
      <form action={setInvoiceStatus} className="rp-form">
        <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value="paid" />
        <fieldset className="methodpick">
          <legend>How was it paid?</legend>
          {methods.map(([k, n]) => (
            <label key={k}><input type="radio" name="method" value={k} checked={method === k} onChange={() => setMethod(k)} /><span>{n}</span></label>
          ))}
        </fieldset>
        <div className="rp-row">
          <label className="rp-date">Date paid<input className="input" type="date" name="paid_on" defaultValue={today} min={issuedOn} max={today} /></label>
          <label className="rp-date">{refLabel}<input className="input" name="reference" maxLength={100} placeholder={refHint} autoComplete="off" /></label>
        </div>
        <div className="rp-proof">
          <span className="lbl">{proofLabel}</span>
          <label className={`drop${file ? " has" : ""}`}>
            <input ref={input} type="file" name="proof" accept="application/pdf,image/png,image/jpeg" onChange={(e) => setFile(e.target.files?.[0]?.name ?? "")} />
            <span className="drop-ico"><Icon name="upload" /></span>
            <span className="drop-text">
              <b>{file || "Choose a file"}</b>
              <small>{file ? "Will be saved with the payment" : "PNG, JPG or PDF, up to 5 MB"}</small>
            </span>
            {file && <button type="button" className="drop-remove" aria-label="Remove file" onClick={(e) => { e.preventDefault(); if (input.current) input.current.value = ""; setFile(""); }}><Icon name="x" /><span>Remove</span></button>}
          </label>
          <span className="note">Kept with the payment for your records. Only the owner and admin can see it.</span>
        </div>
        <button className="btn primary big" type="submit">Record payment of {total}</button>
      </form>
    </section>
  );
}
