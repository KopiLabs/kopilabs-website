// The customer list as a spreadsheet. Owner and admin only; runs as the signed-in person, so only their own business comes back.
import { contactsAndBookings, getHub, ymdIn } from "@/lib/hub";

export const dynamic = "force-dynamic";

// Quoted, and anything a spreadsheet would run as a formula is kept as text.
const cell = (v: string) => `"${(/^[=@\t\r]|^[+-](?![\d ()-]*$)/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`;

export async function GET() {
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) return new Response("Not allowed", { status: 403 });
  const { contacts } = await contactsAndBookings(hub.workspace);
  const children = new Map<string, string[]>();
  for (const c of contacts) if (c.kind === "student" && c.parent_id) children.set(c.parent_id, [...(children.get(c.parent_id) ?? []), c.name]);
  const rows = [["Name", "Phone", "Email", "Children", "Status", "Tags"],
    ...contacts.filter((c) => c.kind === "parent").map((c) => [c.name, c.phone ?? "", c.email ?? "", (children.get(c.id) ?? []).join("; "), c.status, (c.tags ?? []).join("; ")])];
  return new Response("\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="customers-${ymdIn(hub.workspace.timezone, new Date())}.csv"`,
    },
  });
}
