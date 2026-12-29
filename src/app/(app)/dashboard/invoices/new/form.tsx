"use client";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { createInvoice, type InvoiceState } from "../../invoice-actions";
import { money } from "@/lib/money";
import { Submit } from "../../../Busy";

type Row = { key: number; description: string; quantity: string; price: string; pkg: string };
type Props = {
  unit: string; // what this business calls a booking, plural: lessons, appointments
  customers: { id: string; name: string }[]; services: { name: string; cents: number }[]; chosen: string;
  packages: { id: string; name: string; sessions: number; cents: number }[]; kidsOf: Record<string, string[]>;
};

export function InvoiceForm({ unit, customers, services, chosen, packages, kidsOf }: Props) {
  const [state, action, pending] = useActionState<InvoiceState, FormData>(createInvoice, {});
  const warn = useRef<HTMLDivElement>(null);
  // the button is at the bottom and the message at the top: bring it into view
  useEffect(() => { if (state.error) warn.current?.scrollIntoView({ block: "center" }); }, [state]);
  const [customer, setCustomer] = useState(chosen);
  const [due, setDue] = useState("");
  const [discount, setDiscount] = useState("");
  const [percent, setPercent] = useState(false); // the discount is a percentage of the items (for example a loyalty discount)
  const [rows, setRows] = useState<Row[]>([{ key: 0, description: "", quantity: "1", price: "", pkg: "" }]);
  const next = () => Math.max(...rows.map((r) => r.key), 0) + 1;
  const set = (key: number, change: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const subtotal = rows.reduce((sum, r) => {
    const q = Number(r.quantity), p = Number(r.price.replace(/[$,\s]/g, ""));
    return sum + (Number.isFinite(q) && Number.isFinite(p) && q > 0 && p >= 0 ? Math.round(q * p * 100) : 0);
  }, 0);
  const typed = Number(discount.replace(/[$,\s]/g, "")) || 0;
  const wanted = percent ? Math.round((subtotal * Math.min(Math.max(typed, 0), 100)) / 100) : Math.round(typed * 100);
  const off = Math.max(0, Math.min(subtotal, wanted));
  const total = subtotal - off;
  const add = (row: Omit<Row, "key">) => {
    const blank = rows.length === 1 && !rows[0].description && !rows[0].price;
    setRows(blank ? [{ key: next(), ...row }] : [...rows, { key: next(), ...row }]);
  };
  const kids = kidsOf[customer] ?? [];
  return (
    // submitted by hand so a warning doesn't wipe what was typed
    <form className="addform" onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); data.set("discount", (off / 100).toFixed(2)); startTransition(() => action(data)); }}>
      <div ref={warn}>{state.error && <p className="alert" role="alert">{state.error}</p>}</div>

      <section className="panel addsec">
        <div><h2>Customer</h2><p className="note">Who the invoice is for.</p></div>
        <div className="addfields">
          <label className="field wide">Customer *
            <select className="input" name="customer" value={customer} onChange={(e) => setCustomer(e.target.value)} required>
              <option value="" disabled>Choose a customer</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="field">Billing address<textarea className="input" name="address" rows={2} maxLength={300} placeholder="Optional" /></label>
          <label className="field">Reference<input className="input" name="reference" maxLength={100} placeholder="Optional, such as a PO number" autoComplete="off" /></label>
          <div className="field">
            <label htmlFor="due">Due date</label>
            <input className="input" id="due" type="date" name="due" value={due} onChange={(e) => setDue(e.target.value)} />
            <span className="invbar">{[7, 14, 30].map((n) => <button type="button" className="btn sm" key={n} onClick={() => setDue(inDays(n))}>In {n} days</button>)}{due && <button type="button" className="btn sm ghost" onClick={() => setDue("")}>Clear</button>}</span>
          </div>
        </div>
      </section>

      <section className="panel addsec">
        <div><h2>Items</h2><p className="note">What is being charged. No GST is added. A discount comes off the whole invoice.</p></div>
        <div className="addfields">
          {rows.map((r, i) => (
            <div className="invrow wide" key={r.key}>
              <input type="hidden" name="package_id" value={r.pkg} />
              <label className="field">{i === 0 ? "Description" : <span className="sr">Description</span>}<input className="input" name="description" value={r.description} onChange={(e) => set(r.key, { description: e.target.value })} maxLength={200} autoComplete="off" /></label>
              <label className="field">{i === 0 ? "Quantity" : <span className="sr">Quantity</span>}<input className="input" name="quantity" inputMode="numeric" value={r.quantity} onChange={(e) => set(r.key, { quantity: e.target.value })} /></label>
              <label className="field">{i === 0 ? "Price each ($)" : <span className="sr">Price each</span>}<input className="input" name="price" inputMode="decimal" placeholder="0.00" value={r.price} onChange={(e) => set(r.key, { price: e.target.value })} /></label>
              {rows.length > 1 ? <button type="button" className="btn sm danger" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>Remove</button> : <span />}
              {r.pkg && <p className="note wide">Prepaid package: the customer gets these {unit} as credits once this invoice is paid.</p>}
            </div>
          ))}
          <div className="wide invbar">
            {rows.length < 30 && <button type="button" className="btn sm" onClick={() => add({ description: "", quantity: "1", price: "", pkg: "" })}>+ Add item</button>}
            {services.length > 0 && (
              <select className="input sm" aria-label="Add from your services" value="" onChange={(e) => { const s = services[Number(e.target.value)]; if (s) add({ description: s.name, quantity: "1", price: (s.cents / 100).toFixed(2), pkg: "" }); }}>
                <option value="">+ Add from your services</option>
                {services.map((s, i) => <option key={i} value={i}>{s.name} ({money(s.cents)})</option>)}
              </select>
            )}
            {packages.length > 0 && (
              <select className="input sm" aria-label="Add a prepaid package" value="" onChange={(e) => { const p = packages[Number(e.target.value)]; if (p) add({ description: p.name, quantity: "1", price: (p.cents / 100).toFixed(2), pkg: p.id }); }}>
                <option value="">+ Add a prepaid package</option>
                {packages.map((p, i) => <option key={p.id} value={i}>{p.name} · {p.sessions} {unit} ({money(p.cents)})</option>)}
              </select>
            )}
          </div>
          {kids.length > 0 && (
            <div className="wide kidchips">
              <span className="note">To bill several people on one invoice, add a line for each:</span>
              {kids.map((k) => <button type="button" className="btn sm" key={k} onClick={() => add({ description: `${k}: `, quantity: "1", price: "", pkg: "" })}>{k}</button>)}
            </div>
          )}
          <div className="field">
            <label htmlFor="disc">Discount</label>
            <input className="input" id="disc" inputMode="decimal" placeholder={percent ? "0" : "0.00"} value={discount} onChange={(e) => setDiscount(e.target.value)} />
            <span className="invbar"><button type="button" className={`btn sm${percent ? "" : " primary"}`} onClick={() => setPercent(false)}>$ amount</button><button type="button" className={`btn sm${percent ? " primary" : ""}`} onClick={() => setPercent(true)}>% off</button></span>
          </div>
          <div className="invsum">
            {off > 0 && <p><span>Subtotal</span><span>{money(subtotal)}</span></p>}
            {off > 0 && <p><span>Discount</span><span>-{money(off)}</span></p>}
            <p><b>Total</b><b>{money(total)}</b></p>
          </div>
        </div>
      </section>

      <section className="panel addsec">
        <div><h2>Note</h2><p className="note">Optional. Printed under the items.</p></div>
        <div className="addfields"><label className="field wide">Note<textarea className="input" name="notes" rows={3} maxLength={500} /></label></div>
      </section>

      <div className="addbar"><Submit className="btn primary" busy={pending}>Create invoice</Submit></div>
    </form>
  );
}
