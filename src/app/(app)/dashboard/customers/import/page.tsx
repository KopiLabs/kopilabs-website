import { redirect } from "next/navigation";
import { getHub, vocab } from "@/lib/hub";
import { Shell } from "../../Shell";
import { ImportForm } from "./form";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) redirect("/dashboard/customers");
  const v = vocab(hub.workspace);
  return (
    <Shell hub={hub} v={v} active="contacts">
      <div className="top"><a className="crumb" href="/dashboard/customers">{v.contacts}</a><span className="crumb-sep">/</span><h1>Import list</h1></div>
      <div className="content">
        <section className="panel importer"><ImportForm clientWord={v.guardian ? v.client : null} /></section>
      </div>
    </Shell>
  );
}
