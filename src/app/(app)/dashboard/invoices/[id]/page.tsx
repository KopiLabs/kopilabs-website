import { notFound, redirect } from "next/navigation";
import { getHub, vocab } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { money } from "@/lib/money";
import { Shell } from "../../Shell";
import { Flash } from "../../Flash";
import Confirm from "../../Confirm";
import { setInvoiceStatus } from "../../invoice-actions";
import { PrintButton } from "./PrintButton";

export const dynamic = "force-dynamic";

const FLASH: Record<string, [string, boolean]> = {
  made: ["Invoice created.", true], paid: ["Marked as paid.", true], unpaid: ["Marked as unpaid.", true], void: ["Invoice voided.", true],
  failed: ["That change was not allowed.", false],
};
const STATUS: Record<string, [string, string]> = { unpaid: ["Unpaid", "amber"], paid: ["Paid", "teal"], void: ["Void", ""] };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const day = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-SG", { day: "numeric", month: "long", year: "numeric" });

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string }> }) {
  const [{ id }, { m }] = await Promise.all([params, searchParams]);
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) redirect("/dashboard");
  if (!UUID.test(id)) notFound();
  const w = hub.workspace, v = vocab(w);
  const db = await supabaseServer();
  const [inv, items, biz] = await Promise.all([
    db.from("invoices").select("id,number,customer_name,customer_phone,contact_id,issued_on,due_on,status,paid_on,notes,total_cents").eq("id", id).eq("workspace_id", w.id).maybeSingle(),
    db.from("invoice_items").select("description,quantity,unit_price_cents").eq("invoice_id", id).order("sort"),
    db.from("workspaces").select("name,address,phone,settings").eq("id", w.id).single(),
  ]);
  if (!inv.data) notFound();
  const i = inv.data, set = ((biz.data?.settings as { invoice?: { paynow?: string; note?: string } } | null)?.invoice) ?? {};
  const [label, tone] = STATUS[i.status] ?? [i.status, ""];
  const flash = m ? FLASH[m] : undefined;
  const hidden = (status: string) => <><input type="hidden" name="id" value={i.id} /><input type="hidden" name="status" value={status} /></>;

  return (
    <Shell hub={hub} v={v} active="invoices">
      <div className="top"><a className="crumb" href="/dashboard/invoices">Invoices</a><span className="crumb-sep" aria-hidden>›</span><h1>{i.number}</h1>
        <div className="add">
          {i.status === "unpaid" && <form action={setInvoiceStatus}>{hidden("paid")}<button className="btn" type="submit">Mark as paid</button></form>}
          {i.status === "paid" && <form action={setInvoiceStatus}>{hidden("unpaid")}<button className="btn" type="submit">Mark as unpaid</button></form>}
          {i.status === "unpaid" && (
            <Confirm trigger="Void" triggerClass="btn danger" title={`Void ${i.number}?`}>
              <p className="note">A voided invoice cannot be used again. Its number stays in your records. To bill the customer, create a new invoice.</p>
              <form action={setInvoiceStatus}>{hidden("void")}<button className="btn danger" type="submit">Yes, void it</button></form>
            </Confirm>
          )}
          <PrintButton />
        </div>
      </div>
      <div className="content">
        {flash && <Flash key={m} text={flash[0]} ok={flash[1]} />}
        <article className="invoice">
          <header>
            <div><h2>{biz.data?.name ?? w.name}</h2>{biz.data?.address && <p>{biz.data.address}</p>}{biz.data?.phone && <p>{biz.data.phone}</p>}</div>
            <div className="r"><h2>Invoice</h2><p><b>{i.number}</b></p><p><span className={`tag ${tone}`}>{label}</span></p></div>
          </header>
          <div className="invmeta">
            <div><span className="note">Billed to</span><p><b>{i.customer_name}</b></p>{i.customer_phone && <p>{i.customer_phone}</p>}</div>
            <div><span className="note">Issued</span><p>{day(i.issued_on)}</p></div>
            <div><span className="note">{i.status === "paid" && i.paid_on ? "Paid on" : "Due"}</span><p>{i.status === "paid" && i.paid_on ? day(i.paid_on) : i.due_on ? day(i.due_on) : "On receipt"}</p></div>
          </div>
          <table className="tbl">
            <thead><tr><th>Description</th><th className="r">Quantity</th><th className="r">Price</th><th className="r">Amount</th></tr></thead>
            <tbody>
              {(items.data ?? []).map((it, n) => (
                <tr key={n}><td>{it.description}</td><td className="r">{it.quantity}</td><td className="r">{money(it.unit_price_cents)}</td><td className="r">{money(it.quantity * it.unit_price_cents)}</td></tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={3} className="r"><b>Total</b></td><td className="r"><b>{money(Number(i.total_cents))}</b></td></tr></tfoot>
          </table>
          {i.notes && <p className="invnote">{i.notes}</p>}
          {(set.paynow || set.note) && (
            <footer>{set.paynow && <p><b>How to pay</b><br />{set.paynow}</p>}{set.note && <p>{set.note}</p>}</footer>
          )}
        </article>
      </div>
    </Shell>
  );
}
