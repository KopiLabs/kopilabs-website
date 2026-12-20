"use client";
import { startTransition, useActionState, useState } from "react";
import { createInvoice, type InvoiceState } from "../../invoice-actions";
import { money } from "@/lib/money";

type Row = { key: number; description: string; quantity: string; price: string };
type Props = { customers: { id: string; name: string }[]; services: { name: string; cents: number }[]; chosen: string };

export function InvoiceForm({ customers, services, chosen }: Props) {
  const [state, action, pending] = useActionState<InvoiceState, FormData>(createInvoice, {});
  const [rows, setRows] = useState<Row[]>([{ key: 0, description: "", quantity: "1", price: "" }]);
  const next = () => Math.max(...rows.map((r) => r.key), 0) + 1;
  const set = (key: number, change: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const total = rows.reduce((sum, r) => {
    const q = Number(r.quantity), p = Number(r.price.replace(/[$,\s]/g, ""));
    return sum + (Number.isFinite(q) && Number.isFinite(p) && q > 0 && p >= 0 ? Math.round(q * p * 100) : 0);
  }, 0);
  const addService = (i: string) => {
    const s = services[Number(i)];
    if (!s) return;
    const blank = rows.length === 1 && !rows[0].description && !rows[0].price;
    const row = { key: next(), description: s.name, quantity: "1", price: (s.cents / 100).toFixed(2) };
    setRows(blank ? [row] : [...rows, row]);
  };
  return (
    // submitted by hand so a warning doesn't wipe what was typed
    <form className="addform" onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); startTransition(() => action(data)); }}>
      <div>{state.error && <p className="alert" role="alert">{state.error}</p>}</div>

      <section className="panel addsec">
        <div><h2>Customer</h2><p className="note">Who the invoice is for.</p></div>
        <div className="addfields">
          <label className="field wide">Customer *
            <select className="input" name="customer" defaultValue={chosen} required>
              <option value="" disabled>Choose a customer</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="field">Due date<input className="input" type="date" name="due" /></label>
        </div>
      </section>

      <section className="panel addsec">
        <div><h2>Items</h2><p className="note">What is being charged. No GST is added.</p></div>
        <div className="addfields">
          {rows.map((r, i) => (
            <div className="invrow wide" key={r.key}>
              <label className="field">{i === 0 ? "Description" : <span className="sr">Description</span>}<input className="input" name="description" value={r.description} onChange={(e) => set(r.key, { description: e.target.value })} maxLength={200} autoComplete="off" /></label>
              <label className="field">{i === 0 ? "Quantity" : <span className="sr">Quantity</span>}<input className="input" name="quantity" inputMode="numeric" value={r.quantity} onChange={(e) => set(r.key, { quantity: e.target.value })} /></label>
              <label className="field">{i === 0 ? "Price each ($)" : <span className="sr">Price each</span>}<input className="input" name="price" inputMode="decimal" placeholder="0.00" value={r.price} onChange={(e) => set(r.key, { price: e.target.value })} /></label>
              {rows.length > 1 ? <button type="button" className="btn sm danger" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>Remove</button> : <span />}
            </div>
          ))}
          <div className="wide invbar">
            {rows.length < 30 && <button type="button" className="btn sm" onClick={() => setRows([...rows, { key: next(), description: "", quantity: "1", price: "" }])}>+ Add item</button>}
            {services.length > 0 && (
              <select className="input sm" aria-label="Add from your services" value="" onChange={(e) => addService(e.target.value)}>
                <option value="">+ Add from your services</option>
                {services.map((s, i) => <option key={i} value={i}>{s.name} ({money(s.cents)})</option>)}
              </select>
            )}
            <b className="invtotal">Total {money(total)}</b>
          </div>
        </div>
      </section>

      <section className="panel addsec">
        <div><h2>Note</h2><p className="note">Optional. Printed under the items.</p></div>
        <div className="addfields"><label className="field wide">Note<textarea className="input" name="notes" rows={3} maxLength={500} /></label></div>
      </section>

      <div className="addbar"><button className="btn primary" type="submit" disabled={pending}>{pending ? "Creating…" : "Create invoice"}</button></div>
    </form>
  );
}
