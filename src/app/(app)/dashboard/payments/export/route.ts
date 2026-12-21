// The payments of one month as a spreadsheet, for the accountant. Owner and admin only; runs as the signed-in person.
import { getHub, ymdIn } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { REASONS, REFUND_REASONS, isMonth, loadPayments, loadRefunds, monthRange } from "@/lib/payments";
import { METHODS } from "@/lib/invoice-data";

export const dynamic = "force-dynamic";

// Quoted, and anything a spreadsheet would run as a formula is kept as text.
const cell = (v: string) => `"${(/^[=@\t\r]|^[+-](?![\d ()-]*$)/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`;

export async function GET(req: Request) {
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) return new Response("Not allowed", { status: 403 });
  const q = new URL(req.url).searchParams;
  const today = ymdIn(hub.workspace.timezone, new Date());
  const month = isMonth(q.get("month")) ? (q.get("month") as string) : today.slice(0, 7);
  const method = q.get("method") ?? "";
  const rows = (await loadPayments(await supabaseServer(), hub.workspace.id, monthRange(month))).filter((p) => p.paid_on.startsWith(month) && (!method || p.payment_method === method));
  const out = [["Date paid", "Receipt", "Invoice", "Customer", "Method", "Reference", "Amount (SGD)", "Status", "Recorded by", "Recorded on", "Reversed on", "Reversed because", "Reversal note"],
    ...rows.map((p) => [p.paid_on, p.reversed_at ? "" : p.receipt_number ?? "", p.number, p.customer_name, METHODS[p.payment_method] ?? "", p.reference, (p.total_cents / 100).toFixed(2), p.reversed_at ? "Reversed" : "Received", p.recorded_by, p.recorded_at.slice(0, 10), p.reversed_at ? p.reversed_at.slice(0, 10) : "", p.reversed_reason ? REASONS[p.reversed_reason] ?? p.reversed_reason : "", p.reversed_note])];
  const refunds = (await loadRefunds(await supabaseServer(), hub.workspace.id, monthRange(month))).filter((r) => !method || r.method === method);
  for (const r of refunds) out.push([r.refunded_on, "", r.number, r.customer_name, METHODS[r.method] ?? "", r.reference, (-r.amount_cents / 100).toFixed(2), r.reversed_at ? "Refund reversed" : "Refund", r.recorded_by_email, r.recorded_at.slice(0, 10), r.reversed_at ? r.reversed_at.slice(0, 10) : "", REFUND_REASONS[r.reason] ?? r.reason, r.reversed_at ? r.reversed_note : r.note]);
  return new Response("\uFEFF" + out.map((r) => r.map(cell).join(",")).join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store", "Content-Disposition": `attachment; filename="payments-${month}.csv"` },
  });
}
