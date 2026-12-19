import { redirect } from "next/navigation";
import { getHub, ROLE_NAMES, teamOf, vocab } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { Shell } from "../../Shell";
import { AddForm, type Box } from "./form";

export const dynamic = "force-dynamic";

export default async function NewCustomerPage() {
  const hub = await getHub();
  if (!hub.workspace || hub.role === "provider") redirect("/dashboard/customers");
  const w = hub.workspace, v = vocab(w);
  const supabase = await supabaseServer();
  const [team, fields] = await Promise.all([
    teamOf(w),
    supabase.from("custom_fields").select("id,label,type,options").eq("workspace_id", w.id).eq("entity", "contact").eq("hidden", false).order("sort").order("label"),
  ]);
  return (
    <Shell hub={hub} v={v} active="contacts">
      <div className="top"><a className="crumb" href="/dashboard/customers">{v.contacts}</a><span className="crumb-sep" aria-hidden>›</span><h1>Add customer</h1></div>
      <div className="content">
        <AddForm guardian={v.guardian} client={v.client} clients={v.clients} boxes={(fields.data ?? []) as Box[]} back="/dashboard/customers"
          team={w.type === "solo" ? [] : team.map((t) => ({ id: t.user_id, label: `${t.email} (${ROLE_NAMES[t.role]})` }))} />
      </div>
    </Shell>
  );
}
