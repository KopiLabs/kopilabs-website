import { redirect } from "next/navigation";
import { getHub, vocab } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { money } from "@/lib/money";
import { Shell } from "../Shell";
import { Flash } from "../Flash";
import { saveInvoiceDetails } from "../invoice-actions";

export const dynamic = "force-dynamic";

const FLASH: Record<string, [string, boolean]> = { saved: ["Invoice details saved.", true], failed: ["Something went wrong. Please try again.", false] };
const STATUS: Record<string, [string, string]> = { unpaid: ["Unpaid", "amber"], paid: ["Paid", "teal"], void: ["Void", ""] };
type Row = { id: string; number: string; customer_name: string; issued_on: string; due_on: string | null; status: string; total_cents: number };
const day = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-SG", { day: "numeric", month: "short", year: "numeric" });

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) redirect("/dashboard");
  const w = hub.workspace, v = vocab(w);
  const db = await supabaseServer();
  const [inv, ws] = await Promise.all([
    db.from("invoices").select("id,number,customer_name,issued_on,due_on,status,total_cents").eq("workspace_id", w.id).order("seq", { ascending: false }).limit(300),
    db.from("workspaces").select("settings").eq("id", w.id).single(),
  ]);
  const rows = (inv.data ?? []) as Row[];
  const owed = rows.filter((r) => r.status === "unpaid").reduce((s, r) => s + Number(r.total_cents), 0);
  const set = ((ws.data?.settings as { invoice?: { paynow?: string; note?: string } } | null)?.invoice) ?? {};
  const flash = m ? FLASH[m] : undefined;

  return (
    <Shell hub={hub} v={v} active="invoices">
      <div className="top"><h1>Invoices</h1><div className="add"><a className="btn primary" href="/dashboard/invoices/new">New invoice</a></div></div>
      <div className="content">
        {flash && <Flash key={m} text={flash[0]} ok={flash[1]} />}
        <div className="grid">
          <section className="panel">
            <header><span>All invoices</span><span className="note">{owed > 0 ? `${money(owed)} unpaid` : "Nothing unpaid"}</span></header>
            {rows.length === 0 ? (
              <div className="empty"><h3>No invoices yet</h3><p>Create one from a customer&apos;s page, or choose New invoice.</p><p><a className="btn primary" href="/dashboard/invoices/new">New invoice</a></p></div>
            ) : (
              <table className="tbl">
                <thead><tr><th>Number</th><th>Customer</th><th>Issued</th><th>Due</th><th className="r">Total</th><th>Status</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td><a href={`/dashboard/invoices/${r.id}`}><b>{r.number}</b></a></td>
                      <td>{r.customer_name}</td>
                      <td className="soft">{day(r.issued_on)}</td>
                      <td className="soft">{r.due_on ? day(r.due_on) : "–"}</td>
                      <td className="r">{money(Number(r.total_cents))}</td>
                      <td><span className={`tag ${STATUS[r.status]?.[1] ?? ""}`}>{STATUS[r.status]?.[0] ?? r.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          <section className="panel">
            <header><span>Printed on every invoice</span></header>
            <form action={saveInvoiceDetails} className="stack" style={{ padding: 16 }}>
              <label className="field">How customers pay<input className="input" name="paynow" defaultValue={set.paynow ?? ""} maxLength={100} placeholder="PayNow to UEN 12345678A" /></label>
              <label className="field">Closing line<textarea className="input" name="note" rows={3} defaultValue={set.note ?? ""} maxLength={300} placeholder="Thank you for your support." style={{ height: "auto", padding: "8px 12px" }} /></label>
              <button className="btn" type="submit">Save</button>
              <p className="note">Your business name, address and phone come from Settings.</p>
            </form>
          </section>
        </div>
      </div>
    </Shell>
  );
}
