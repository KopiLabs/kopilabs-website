// Payments come from the payment ledger (invoice_payments): one permanent row per payment recorded on an invoice. Undoing a payment keeps its row and
// marks it reversed, so the Payments page, the CSV and each invoice's own history always agree and nothing is ever lost.
import type { SupabaseClient } from "@supabase/supabase-js";

export type Payment = {
  id: string; invoice_id: string; number: string; receipt_number: string | null; customer_name: string;
  paid_on: string; payment_method: string; total_cents: number;
  recorded_at: string; recorded_by: string; reversed_at: string | null; reversed_by: string;
  reference: string; proof_path: string | null; proof_name: string | null;
};

type Raw = {
  id: string; invoice_id: string; amount_cents: number; method: string; paid_on: string; recorded_at: string; recorded_by_email: string; reference: string; proof_path: string | null; proof_name: string | null;
  reversed_at: string | null; reversed_by_email: string;
  invoice: { number: string; receipt_number: string | null; customer_name: string } | { number: string; receipt_number: string | null; customer_name: string }[] | null;
};
const COLS = "id,invoice_id,amount_cents,method,paid_on,recorded_at,recorded_by_email,reference,proof_path,proof_name,reversed_at,reversed_by_email,invoice:invoices(number,receipt_number,customer_name)";
const shape = (r: Raw): Payment => {
  const inv = Array.isArray(r.invoice) ? r.invoice[0] : r.invoice;
  return { id: r.id, invoice_id: r.invoice_id, number: inv?.number ?? "", receipt_number: inv?.receipt_number ?? null, customer_name: inv?.customer_name ?? "",
    paid_on: r.paid_on, payment_method: r.method, total_cents: Number(r.amount_cents), recorded_at: r.recorded_at, recorded_by: r.recorded_by_email,
    reversed_at: r.reversed_at, reversed_by: r.reversed_by_email, reference: r.reference ?? "", proof_path: r.proof_path, proof_name: r.proof_name };
};

// every payment of the business, newest first, including reversed ones (shown as reversed and never counted as money received)
export async function loadPayments(db: SupabaseClient, workspaceId: string): Promise<Payment[]> {
  const { data } = await db.from("invoice_payments").select(COLS).eq("workspace_id", workspaceId).order("paid_on", { ascending: false }).order("recorded_at", { ascending: false }).limit(3000);
  return ((data ?? []) as unknown as Raw[]).map(shape);
}

// the history of one invoice, oldest first
export async function loadInvoicePayments(db: SupabaseClient, workspaceId: string, invoiceId: string): Promise<Payment[]> {
  const { data } = await db.from("invoice_payments").select(COLS).eq("workspace_id", workspaceId).eq("invoice_id", invoiceId).order("recorded_at");
  return ((data ?? []) as unknown as Raw[]).map(shape);
}

// Short-lived links to proof files (private bucket): path -> URL. Only the owner and admin can create them; the database checks again.
export async function proofLinks(db: SupabaseClient, rows: Payment[]): Promise<Map<string, string>> {
  const paths = [...new Set(rows.map((p) => p.proof_path).filter((x): x is string => !!x))];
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
