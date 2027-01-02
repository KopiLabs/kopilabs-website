"use client";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { readAmount } from "@/lib/month-bill";
import type { MonthRow } from "@/lib/month-bill-data";
import { money } from "@/lib/money";
import { billMonth, type InvoiceState } from "../invoice-actions";
import { Submit } from "../../Busy";

const plain = (cents: number) => (cents / 100).toFixed(2);

export function MonthForm({ month, rows, today, due: week, sends }: { month: string; rows: MonthRow[]; today: string; due: string; sends: boolean }) {
  const [state, action, pending] = useActionState<InvoiceState, FormData>(billMonth, {});
  const warn = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (state.error) warn.current?.scrollIntoView({ block: "center" }); }, [state]);
  // ticked unless something says to look first
  const [on, setOn] = useState(() => new Set(rows.filter((r) => !r.warn.length && r.total > 0).map((r) => r.contact)));
  const [amount, setAmount] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.contact, r.total ? plain(r.total) : ""])));
  const [due, setDue] = useState(week);
  const tick = (id: string) => setOn((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const picked = rows.filter((r) => on.has(r.contact)), sum = picked.reduce((s, r) => s + (readAmount(amount[r.contact]) ?? 0), 0);
  const wrong = picked.filter((r) => readAmount(amount[r.contact]) === null);

  const row = (r: MonthRow) => {
    const id = r.contact, ticked = on.has(id), typed = readAmount(amount[id]);
    return (
      <li className={`billrow${ticked ? "" : " off"}`} key={id}>
        <input type="checkbox" id={`c-${id}`} checked={ticked} onChange={() => tick(id)} />
        <div>
          <label htmlFor={`c-${id}`}>{r.name}</label>
          {r.lines.map((l, i) => <p key={i}>{l.description.replace(/, [A-Z][a-z]+ 20\d\d/, "")}: {l.quantity} × {money(l.cents)}</p>)}
          {r.missed > 0 && <p>Includes {r.missed} no-show{r.missed === 1 ? "" : "s"}.</p>}
          {r.warn.map((x) => <p className="late" key={x}>{x}</p>)}
          {ticked && typed !== null && typed !== r.total && r.total > 0 && <p>Changed from {money(r.total)}. The invoice shows one amount for the month.</p>}
        </div>
        <label className="billamt"><span className="sr">Amount for {r.name}</span>$<input className="input" inputMode="decimal" autoComplete="off" value={amount[id]} disabled={!ticked} aria-invalid={ticked && typed === null}
          onChange={(e) => setAmount({ ...amount, [id]: e.target.value })} /></label>
      </li>
    );
  };
  const ready = rows.filter((r) => !r.warn.length), check = rows.filter((r) => r.warn.length);

  return (
    <form className="billform" onSubmit={(e) => {
      e.preventDefault();
      if (pending || !picked.length || wrong.length) return;
      const f = new FormData();
      f.set("month", month); f.set("due", due);
      // total and count go along too: if the lessons changed while this was open, that customer is skipped instead of billed a wrong amount
      f.set("rows", JSON.stringify(picked.map((r) => ({ contact: r.contact, amount: readAmount(amount[r.contact]), total: r.total, count: r.count }))));
      startTransition(() => action(f));
    }}>
      {state.error && <p className="alert" role="alert" ref={warn}>{state.error}</p>}
      {ready.length > 0 && <section className="panel"><header><span>Ready to invoice</span><span className="note">{ready.length} {ready.length === 1 ? "customer" : "customers"}</span></header><ul className="needs">{ready.map(row)}</ul></section>}
      {check.length > 0 && <section className="panel"><header><span>Check these first</span><span className="note">Tick the ones to invoice</span></header><ul className="needs">{check.map(row)}</ul></section>}
      <section className="panel billbar">
        <label className="fl">Due date<input className="input" type="date" required min={today} value={due} onChange={(e) => setDue(e.target.value)} /></label>
        <div>
          <p className="note" role="status">{wrong.length ? `Type an amount for ${wrong.slice(0, 3).map((r) => r.name).join(", ")}${wrong.length > 3 ? ` and ${wrong.length - 3} more` : ""}.`
            : !picked.length ? "Tick at least one customer."
            : sends ? "Customers on the bot are sent their invoice straight away." : "Nobody is messaged. Each new invoice has a link you can copy and send."}</p>
          <Submit className="btn primary" busy={pending} disabled={!picked.length || wrong.length > 0}>Create {picked.length} {picked.length === 1 ? "invoice" : "invoices"} · {money(sum)}</Submit>
        </div>
      </section>
    </form>
  );
}
