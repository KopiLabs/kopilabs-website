import { pageAll } from "@/lib/page-all";
import { redirect } from "next/navigation";
import { getHub, vocab } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { Shell } from "../../Shell";
import { InvoiceForm } from "./form";

export const dynamic = "force-dynamic";

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ for?: string }> }) {
  const { for: chosen } = await searchParams;
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) redirect("/dashboard");
  const w = hub.workspace, v = vocab(w);
  const db = await supabaseServer();
  const [customers, services, packages, kids] = await Promise.all([
    // the person who pays: a parent, or an adult learning for themselves (not a child listed under a parent)
    pageAll<{ id: string; name: string }>((a, b) => db.from("contacts").select("id,name").eq("workspace_id", w.id).is("parent_id", null).order("name").order("id").range(a, b)),
    db.from("services").select("name,price_cents").eq("workspace_id", w.id).eq("active", true).order("name"),
    db.from("packages").select("id,name,sessions,price_cents").eq("workspace_id", w.id).eq("active", true).order("name"),
    pageAll<{ name: string; parent_id: string }>((a, b) => db.from("contacts").select("name,parent_id").eq("workspace_id", w.id).not("parent_id", "is", null).order("name").order("id").range(a, b)),
  ]);
  const kidsOf: Record<string, string[]> = {};
  for (const k of kids.data ?? []) (kidsOf[k.parent_id as string] ??= []).push(k.name as string);
  return (
    <Shell hub={hub} v={v} active="invoices">
      <div className="top"><a className="crumb" href="/dashboard/invoices">Invoices</a><span className="crumb-sep" aria-hidden>›</span><h1>New invoice</h1></div>
      <div className="content">
        <InvoiceForm unit={v.sessions.toLowerCase()} kidsOf={kidsOf} packages={(packages.data ?? []).map((p) => ({ id: p.id as string, name: p.name as string, sessions: Number(p.sessions), cents: Number(p.price_cents) }))} customers={(customers.data ?? []) as { id: string; name: string }[]} chosen={chosen ?? ""}
          services={(services.data ?? []).map((s) => ({ name: s.name as string, cents: Number(s.price_cents) || 0 }))} />
      </div>
    </Shell>
  );
}
