// Payments come from the payment ledger (invoice_payments): one permanent row per payment recorded on an invoice. Undoing a payment keeps its row and
// marks it reversed, so the Payments page, the CSV and each invoice's own history always agree and nothing is ever lost.
import type { SupabaseClient } from "@supabase/supabase-js";
import { pageAll } from "@/lib/page-all";

export type Payment = {
  id: string; invoice_id: string; number: string; receipt_number: string | null; customer_name: string;
  paid_on: string; payment_method: string; total_cents: number;
  recorded_at: string; recorded_by: string; reversed_at: string | null; reversed_by: string;
  reference: string; proofs: { path: string; name: string }[]; reversed_reason: string | null; reversed_note: string;
};

// why a payment was undone (chosen when undoing; kept with it for good)
export const REASONS: Record<string, string> = { mistake: "Recorded by mistake", refunded: "Refunded to the customer", bounced: "Cheque bounced", other: "Other" };
// recorded well after the day it was paid (a payment entered late can change a month that was already reported)
export const enteredLate = (p: { paid_on: string; recorded_at: string }, tz: string) =>
  (Date.parse(`${new Date(p.recorded_at).toLocaleDateString("en-CA", { timeZone: tz })}T00:00:00Z`) - Date.parse(`${p.paid_on}T00:00:00Z`)) / 86400000 > 7;

type Raw = {
  id: string; invoice_id: string; amount_cents: number; method: string; paid_on: string; recorded_at: string; recorded_by_email: string; reference: string; proofs: { path: string; name: string }[];
  reversed_at: string | null; reversed_by_email: string; reversed_reason: string | null; reversed_note: string;
  invoice: { number: string; receipt_number: string | null; customer_name: string } | { number: string; receipt_number: string | null; customer_name: string }[] | null;
};
const COLS = "id,invoice_id,amount_cents,method,paid_on,recorded_at,recorded_by_email,reference,proofs,reversed_at,reversed_by_email,reversed_reason,reversed_note,invoice:invoices(number,receipt_number,customer_name)";
const shape = (r: Raw): Payment => {
  const inv = Array.isArray(r.invoice) ? r.invoice[0] : r.invoice;
  return { id: r.id, invoice_id: r.invoice_id, number: inv?.number ?? "", receipt_number: inv?.receipt_number ?? null, customer_name: inv?.customer_name ?? "",
    paid_on: r.paid_on, payment_method: r.method, total_cents: Number(r.amount_cents), recorded_at: r.recorded_at, recorded_by: r.recorded_by_email,
    reversed_at: r.reversed_at, reversed_by: r.reversed_by_email, reference: r.reference ?? "", proofs: Array.isArray(r.proofs) ? r.proofs : [], reversed_reason: r.reversed_reason, reversed_note: r.reversed_note ?? "" };
};

// the payments of the business, newest first, including reversed ones (shown as reversed and never counted as money received).
// With a range (YYYY-MM-DD) only those days are read, so a month's totals are right however many payments there are in all.
export async function loadPayments(db: SupabaseClient, workspaceId: string, range?: { from: string; to: string }): Promise<Payment[]> {
  const { data } = await pageAll<Raw>((a, b) => {
    let q = db.from("invoice_payments").select(COLS).eq("workspace_id", workspaceId);
    if (range) q = q.gte("paid_on", range.from).lte("paid_on", range.to);
    return q.order("paid_on", { ascending: false }).order("recorded_at", { ascending: false }).order("id").range(a, b);
  }, range ? 100000 : 3000);
  return data.map(shape);
}

// the first month that has any payment, so the month picker covers every month without reading every payment
export async function firstPaymentMonth(db: SupabaseClient, workspaceId: string): Promise<string | null> {
  const { data } = await db.from("invoice_payments").select("paid_on").eq("workspace_id", workspaceId).order("paid_on").limit(1);
  return data?.[0]?.paid_on?.slice(0, 7) ?? null;
}

export const monthRange = (m: string) => {
  const [y, mo] = m.split("-").map(Number);
  return { from: `${m}-01`, to: `${m}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, "0")}` };
};

// the history of one invoice, oldest first
export async function loadInvoicePayments(db: SupabaseClient, workspaceId: string, invoiceId: string): Promise<Payment[]> {
  const { data } = await db.from("invoice_payments").select(COLS).eq("workspace_id", workspaceId).eq("invoice_id", invoiceId).order("recorded_at");
  return ((data ?? []) as unknown as Raw[]).map(shape);
}

// Short-lived links to proof files (private bucket): path -> URL. Only the owner and admin can create them; the database checks again.
export async function proofLinks(db: SupabaseClient, rows: Payment[]): Promise<Map<string, string>> {
  const paths = [...new Set(rows.flatMap((p) => p.proofs.map((x) => x.path)))];
  const out = new Map<string, string>();
  if (!paths.length) return out;
  const { data } = await db.storage.from("payment-proofs").createSignedUrls(paths, 300);
  for (const d of data ?? []) if (d.path && d.signedUrl) out.set(d.path, d.signedUrl);
  return out;
}

export const live = (p: Payment) => p.reversed_at === null;
export const isMonth = (m: unknown): m is string => typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

// Monday of the week that contains a date (YYYY-MM-DD)
export function weekStart(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// Refunds: money given back. Each is its own permanent entry on the invoice (never an edit of the payment); reversing one keeps it, marked reversed.
export const REFUND_REASONS: Record<string, string> = { cancelled: "Customer cancelled", not_provided: "Service not provided", overpaid: "Customer overpaid", goodwill: "Goodwill", other: "Other" };
export type Refund = {
  id: string; invoice_id: string; amount_cents: number; method: string; refunded_on: string; reason: string; note: string; reference: string; removed_credits: boolean;
  recorded_at: string; recorded_by_email: string; reversed_at: string | null; reversed_by_email: string; reversed_note: string;
};
export const liveRefund = (r: { reversed_at: string | null }) => !r.reversed_at;
export async function loadInvoiceRefunds(db: SupabaseClient, workspaceId: string, invoiceId: string): Promise<Refund[]> {
  const { data } = await db.from("invoice_refunds")
    .select("id,invoice_id,amount_cents,method,refunded_on,reason,note,reference,removed_credits,recorded_at,recorded_by_email,reversed_at,reversed_by_email,reversed_note")
    .eq("workspace_id", workspaceId).eq("invoice_id", invoiceId).order("recorded_at");
  return ((data ?? []) as Refund[]).map((r) => ({ ...r, amount_cents: Number(r.amount_cents) }));
}

// the refunds given in a range of days, for the Payments page and the CSV (reversed ones are kept in the list but never counted)
export type RefundRow = Refund & { number: string; customer_name: string };
export async function loadRefunds(db: SupabaseClient, workspaceId: string, range: { from: string; to: string }): Promise<RefundRow[]> {
  const { data } = await pageAll<unknown>((a, b) => db.from("invoice_refunds")
    .select("id,invoice_id,amount_cents,method,refunded_on,reason,note,reference,removed_credits,recorded_at,recorded_by_email,reversed_at,reversed_by_email,reversed_note,invoice:invoices(number,customer_name)")
    .eq("workspace_id", workspaceId).gte("refunded_on", range.from).lte("refunded_on", range.to).order("refunded_on", { ascending: false }).order("id").range(a, b));
  return (data as unknown as (Refund & { invoice: { number: string; customer_name: string } | { number: string; customer_name: string }[] | null })[]).map((r) => {
    const inv = Array.isArray(r.invoice) ? r.invoice[0] : r.invoice;
    return { ...r, amount_cents: Number(r.amount_cents), number: inv?.number ?? "", customer_name: inv?.customer_name ?? "" };
  });
}
