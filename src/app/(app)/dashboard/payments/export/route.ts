// The payments of one month as a spreadsheet, for the accountant. Owner and admin only; runs as the signed-in person.
import { getHub } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { isMonth, loadPayments } from "@/lib/payments";
import { METHODS } from "@/lib/invoice-data";

export const dynamic = "force-dynamic";

// Quoted, and anything a spreadsheet would run as a formula is kept as text.
const cell = (v: string) => `"${(/^[=@\t\r]|^[+-](?![\d ()-]*$)/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`;

export async function GET(req: Request) {
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) return new Response("Not allowed", { status: 403 });
  const q = new URL(req.url).searchParams;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Singapore" });
  const month = isMonth(q.get("month")) ? (q.get("month") as string) : today.slice(0, 7);
  const method = q.get("method") ?? "";
  const rows = (await loadPayments(await supabaseServer(), hub.workspace.id)).filter((p) => p.paid_on.startsWith(month) && (!method || p.payment_method === method));
  const out = [["Date paid", "Receipt", "Invoice", "Customer", "Method", "Amount (SGD)"],
    ...rows.map((p) => [p.paid_on, p.receipt_number ?? "", p.number, p.customer_name, METHODS[p.payment_method ?? ""] ?? "", (p.total_cents / 100).toFixed(2)])];
  return new Response("\uFEFF" + out.map((r) => r.map(cell).join(",")).join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store", "Content-Disposition": `attachment; filename="payments-${month}.csv"` },
  });
}
