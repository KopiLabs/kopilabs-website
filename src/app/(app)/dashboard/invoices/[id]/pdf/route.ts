// Downloads an invoice (or, with ?type=receipt, its receipt) as a PDF. Owner and admin only.
import { getHub } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { loadDoc } from "@/lib/invoice-data";
import { invoicePdf } from "@/lib/invoice-pdf";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) return new Response("Not allowed", { status: 403 });
  if (!UUID.test(id)) return new Response("Not found", { status: 404 });
  const kind = new URL(req.url).searchParams.get("type") === "receipt" ? "receipt" : "invoice";
  const doc = await loadDoc(await supabaseServer(), hub.workspace.id, id, kind);
  if (!doc) return new Response("Not found", { status: 404 });
  const bytes = await invoicePdf(doc);
  return new Response(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${doc.number}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
