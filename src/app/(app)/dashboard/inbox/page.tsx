import { redirect } from "next/navigation";
import { getHub, vocab } from "@/lib/hub";
import { Shell } from "../Shell";
import { Inbox } from "./Inbox";
import { loadInbox } from "./load";

export const dynamic = "force-dynamic";

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ c?: string; b?: string }> }) {
  const { c, b } = await searchParams;
  // [Open in Inbox] names the business: open it first if they're a member (inbox/open), else the picker
  if (b) redirect(`/dashboard/inbox/open?b=${encodeURIComponent(b)}${c ? `&c=${encodeURIComponent(c)}` : ""}`);
  const hub = await getHub();
  if (!hub.workspace) redirect("/dashboard");
  // owner, admin and front desk only
  if (hub.role === "provider") redirect("/dashboard");
  const { chats, keepDays, waiting, messagesHere } = await loadInbox(hub.workspace, hub.userId);
  return (
    <Shell hub={hub} v={vocab(hub.workspace)} active="inbox" waiting={waiting}>
      <div className="top"><h1>Inbox</h1></div>
      <Inbox first={/^[0-9a-f-]{36}$/i.test(c ?? "") ? c! : null} canSet={hub.role === "owner" || hub.role === "admin"} canReply={hub.workspace.replies === true} owner={hub.role === "owner"} me={hub.userId} chats={chats} keepDays={keepDays} messagesHere={messagesHere} at={Math.floor(Date.now() / 1000)} business={hub.workspace.id} />
    </Shell>
  );
}
