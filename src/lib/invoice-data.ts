// What an invoice or receipt shows, read once so the page and the PDF always agree. Owner and admin only (row level security
// also enforces this: other roles read no invoice rows).
import type { SupabaseClient } from "@supabase/supabase-js";
import { paynowPayload, paynowProxy, qrRows } from "./paynow";

export const METHODS: Record<string, string> = { paynow: "PayNow", cash: "Cash", bank_transfer: "Bank transfer", card: "Card", cheque: "Cheque", other: "Other" };
export type InvoiceSettings = { paynow?: string; note?: string; uen?: string; email?: string; terms?: string; paynow_id?: string };
export type Item = { description: string; quantity: number; unit_price_cents: number };
export type DocData = {
  kind: "invoice" | "receipt"; id: string; status: string;
  number: string; invoiceNumber: string; receiptNumber: string | null;
  business: { name: string; address: string; phone: string; email: string; uen: string };
  customer: { name: string; phone: string; email: string; address: string };
  issuedOn: string; dueOn: string | null; paidOn: string | null; method: string | null; reference: string;
  items: Item[]; subtotal: number; discount: number; total: number;
  paid: number; balance: number; // money received so far, and what is still owed (an unpaid invoice with paid > 0 is partly paid)
  payments: { paidOn: string; method: string; reference: string; amount: number }[]; // payments still counted, oldest first
  notes: string; payHow: string; terms: string; closing: string;
  payQr: string[] | null; // rows of 0 and 1: the PayNow QR, only on an unpaid invoice when a PayNow number or UEN is saved
};

// the label to show for an invoice: unpaid with some money received is "partly paid"
export const statusLabel = (status: string, paid: number): [string, string] =>
  status === "unpaid" && paid > 0 ? ["Partly paid", "amber"] : status === "paid" ? ["Paid", "teal"] : status === "void" ? ["Void", ""] : ["Unpaid", "amber"];

export const longDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-SG", { day: "numeric", month: "long", year: "numeric" });

export async function loadDoc(db: SupabaseClient, workspaceId: string, id: string, kind: "invoice" | "receipt"): Promise<DocData | null> {
  const [inv, items, biz, pays] = await Promise.all([
    db.from("invoices").select("id,number,receipt_number,customer_name,customer_phone,customer_email,customer_address,reference,issued_on,due_on,status,paid_on,payment_method,notes,subtotal_cents,discount_cents,total_cents,paid_cents")
      .eq("id", id).eq("workspace_id", workspaceId).maybeSingle(),
    db.from("invoice_items").select("description,quantity,unit_price_cents").eq("invoice_id", id).order("sort"),
    db.from("workspaces").select("name,address,phone,settings").eq("id", workspaceId).single(),
    db.from("invoice_payments").select("paid_on,method,reference,amount_cents").eq("invoice_id", id).is("reversed_at", null).order("recorded_at"),
  ]);
  const i = inv.data;
  if (!i || (kind === "receipt" && (Number(i.paid_cents) <= 0 || !i.receipt_number))) return null;
  const set = ((biz.data?.settings as { invoice?: InvoiceSettings } | null)?.invoice) ?? {};
  const proxy = paynowProxy(set.paynow_id ?? "");
  const payQr = kind === "invoice" && i.status === "unpaid" && proxy && Number(i.total_cents) - Number(i.paid_cents) > 0
    ? qrRows(paynowPayload({ proxy, amountCents: Number(i.total_cents) - Number(i.paid_cents), name: biz.data?.name ?? "", reference: i.number })) : null;
  return {
    kind, id: i.id, status: i.status, number: kind === "receipt" ? i.receipt_number : i.number, invoiceNumber: i.number, receiptNumber: i.receipt_number,
    business: { name: biz.data?.name ?? "", address: biz.data?.address ?? "", phone: biz.data?.phone ?? "", email: set.email ?? "", uen: set.uen ?? "" },
    customer: { name: i.customer_name, phone: i.customer_phone, email: i.customer_email, address: i.customer_address },
    issuedOn: i.issued_on, dueOn: i.due_on, paidOn: i.paid_on, method: i.payment_method, reference: i.reference,
    items: (items.data ?? []) as Item[], subtotal: Number(i.subtotal_cents), discount: Number(i.discount_cents), total: Number(i.total_cents), paid: Number(i.paid_cents), balance: Number(i.total_cents) - Number(i.paid_cents),
    payments: (pays.data ?? []).map((p) => ({ paidOn: p.paid_on as string, method: p.method as string, reference: (p.reference as string) ?? "", amount: Number(p.amount_cents) })),
    notes: i.notes, payHow: set.paynow ?? "", terms: set.terms ?? "", closing: set.note ?? "", payQr,
  };
}
