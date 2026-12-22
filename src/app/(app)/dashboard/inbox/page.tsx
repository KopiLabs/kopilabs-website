import { redirect } from "next/navigation";
import { getHub, vocab } from "@/lib/hub";
import { Shell } from "../Shell";
import { Inbox } from "./Inbox";

export const dynamic = "force-dynamic";

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const { c } = await searchParams;
  const hub = await getHub();
  if (!hub.workspace) redirect("/dashboard");
  // owner, admin and front desk only
  if (hub.role === "provider") redirect("/dashboard");
  return (
    <Shell hub={hub} v={vocab(hub.workspace)} active="inbox">
      <div className="top"><h1>Inbox</h1></div>
      <Inbox first={/^[0-9a-f-]{36}$/i.test(c ?? "") ? c! : null} canSet={hub.role === "owner" || hub.role === "admin"} />
    </Shell>
  );
}
