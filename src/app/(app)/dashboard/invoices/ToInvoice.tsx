import { addDays } from "@/lib/hub";
import { addMonth, monthName } from "@/lib/month-bill";
import type { Month } from "@/lib/month-bill-data";
import { MonthForm } from "./ToInvoiceForm";

// The "To invoice" tab: everyone with something booked in a month and no invoice for it yet, and one press to make all the invoices.
export function ToInvoice({ data, month, now, today, words, stamp }: { data: Month; month: string; now: string; today: string; words: { session: string; sessions: string }; stamp: string }) {
  const { rows, nobody, sends } = data, name = monthName(month);
  const open = rows.filter((r) => !r.billed), done = rows.filter((r) => r.billed);
  const go = (n: number) => {
    const to = addMonth(month, n);
    return to < addMonth(now, -12) || to > addMonth(now, 2) ? <span /> : <a className="btn sm" href={`/dashboard/invoices?tab=todo&month=${to}`} aria-label={monthName(to)}>{n < 0 ? "‹" : "›"}</a>;
  };
  return (
    <>
      <div className="monthhead">
        <nav className="monthpick" aria-label="Month">{go(-1)}<h2>{name}</h2>{go(1)}</nav>
        {open.length > 0 && <p className="note">Customers with {words.sessions} in {name} and no invoice for them yet. Untick anyone or change an amount, then create them all at once.</p>}
      </div>
      {open.length > 0 ? (
        <MonthForm key={`${month}${stamp}${open.map((r) => `${r.contact}${r.total}`).join()}`} month={month} rows={open} today={today} due={addDays(today, 7)} sends={sends} />
      ) : (
        <section className="panel"><div className="empty">
          <h3>{done.length ? `Everyone is invoiced for ${name}` : `Nothing to invoice for ${name}`}</h3>
          <p>{done.length ? "Nothing left to do here." : `Customers show here once they have ${words.sessions} booked in this month. Free first-time offers are left out.`}</p>
        </div></section>
      )}
      {nobody > 0 && <p className="note">{nobody} {nobody === 1 ? `${words.session} has` : `${words.sessions} have`} no customer saved, so {nobody === 1 ? "it isn't" : "they aren't"} listed.</p>}
      {done.length > 0 && (
        <section className="panel">
          <header><span>Already invoiced</span><span className="note">{done.length}</span></header>
          <ul className="needs">
            {done.map((r) => (
              <li className="need" key={r.contact}>
                <div><b>{r.name}</b>{r.since > 0 && <p className="late">{r.since} more booked since this invoice. Add {r.since === 1 ? "it" : "them"} with New invoice.</p>}</div>
                <span className="acts"><a className="btn sm" href={`/dashboard/invoices/${r.billed!.id}`}>{r.billed!.number}</a></span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
