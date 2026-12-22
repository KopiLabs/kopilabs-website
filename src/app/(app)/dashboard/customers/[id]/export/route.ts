// Everything the business holds about one customer (and their children), as a file to hand over on a request for their data.
// Owner and admin only; the database function checks the same and only returns this business's records.
import { getHub, ymdIn } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const hub = await getHub();
  const { id } = await params;
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) return new Response("Not allowed", { status: 403 });
  if (!UUID.test(id)) return new Response("Not found", { status: 404 });
  const db = await supabaseServer();
  const { data, error } = await db.rpc("export_customer_data", { p_workspace: hub.workspace.id, p_contact: id });
  if (error) return new Response(error.code === "P0002" ? "Not found" : "Something went wrong", { status: error.code === "P0002" ? 404 : 500 });
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="customer-data-${id.slice(0, 8)}-${ymdIn(hub.workspace.timezone, new Date())}.json"`,
    },
  });
}
