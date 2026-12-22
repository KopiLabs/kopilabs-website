import { redirect } from "next/navigation";
import { getHub, vocab } from "@/lib/hub";
import { sampleChatsFor } from "@/lib/sample";
import { Shell } from "../Shell";
import { Inbox } from "./Inbox";

export const dynamic = "force-dynamic";

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const { c } = await searchParams;
  const hub = await getHub();
  if (!hub.workspace) redirect("/dashboard");
  // owner, admin and front desk only; not on the live site while it is a sample
  if (hub.role === "provider" || !sampleChatsFor(hub.workspace.slug)) redirect("/dashboard");
  return (
    <Shell hub={hub} v={vocab(hub.workspace)} active="inbox">
      <div className="top"><h1>Inbox</h1></div>
      <Inbox first={/^\d{1,6}$/.test(c ?? "") ? Number(c) : null} canSet={hub.role === "owner" || hub.role === "admin"} />
    </Shell>
  );
}
