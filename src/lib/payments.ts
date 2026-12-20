// Payments = the invoices that have been paid, seen as money received. One source of truth with Invoices: recording a payment on an invoice
// is what puts a row here, so the two pages can never disagree.
import type { SupabaseClient } from "@supabase/supabase-js";

export type Payment = { id: string; number: string; receipt_number: string | null; customer_name: string; paid_on: string; payment_method: string | null; total_cents: number };

export async function loadPayments(db: SupabaseClient, workspaceId: string): Promise<Payment[]> {
  const { data } = await db.from("invoices").select("id,number,receipt_number,customer_name,paid_on,payment_method,total_cents")
    .eq("workspace_id", workspaceId).eq("status", "paid").not("paid_on", "is", null).order("paid_on", { ascending: false }).order("seq", { ascending: false }).limit(3000);
  return ((data ?? []) as Payment[]).map((p) => ({ ...p, total_cents: Number(p.total_cents) }));
}

export const isMonth = (m: unknown): m is string => typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

// Monday of the week that contains a date (YYYY-MM-DD)
export function weekStart(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
