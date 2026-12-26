"use server";
// The Inbox's buttons. Each runs as the signed-in person, in the business they have open: the one getHub gives (picked at login or
// with "Switch business", kopilabs-website#56), never one from the page, and the database checks the role again (kopilabs-website#52).
// The page only says which business it was showing (`shown`), and is refused if that isn't the open one: a tab left on another
// business saves nothing there. A refusal comes back as words for the page to show.
import { revalidatePath } from "next/cache";
import { getHub } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";

// lost: no clear answer came back, so it may have been saved all the same
export type Done = { error?: string; lost?: boolean };
const UUID = /^[0-9a-f-]{36}$/i;
const WHY: Record<string, string> = {
  not_allowed: "You can't do that here.",
  unknown_contact: "That chat isn't here any more.",
  bad_body: "A reply can be 1 to 2000 characters.",
  chat_ended: "This chat is closed, so the bot is answering them. Reopen it to reply.",
  someone_else: "Someone else is replying to this parent. Take over to reply.",
  bad_days: "Pick one of the times in the list.",
  replies_off: "Replies from the Inbox are off, so that wasn't sent. The owner can turn them on in Settings.",
  other_business: "This tab was on another business, so nothing was saved.",
};

async function run(shown: string, fn: string, args: Record<string, unknown>, managers = false, first?: (hub: Awaited<ReturnType<typeof getHub>>) => Promise<Done | null>): Promise<Done> {
  const hub = await getHub();
  if (!hub.workspace || hub.role === "provider" || (managers && hub.role !== "owner" && hub.role !== "admin")) return { error: WHY.not_allowed };
  if (shown !== hub.workspace.id) return { error: WHY.other_business }; // the page then reads again and moves to the open one
  const stop = await first?.(hub);
  if (stop) return stop;
  const db = await supabaseServer();
  const { error } = await db.rpc(fn, { p_workspace: hub.workspace.id, ...args });
  revalidatePath("/dashboard/inbox");
  return error ? { error: (error.hint && WHY[error.hint]) || "That didn't work. Please try again.", lost: !error.code } : {};
}
const chat = (id: string) => (UUID.test(String(id)) ? id : null);

// shown: the business the page was showing (a check only, see the top). takeOver: the reply also takes the chat from whoever has it.
// after: only on a second try, when the first got no answer: the time (in seconds) of the last staff message the page knew of. If
// this person's same words were saved since, the first try did work, so it isn't sent again.
export async function sendReply(shown: string, id: string, text: string, takeOver: boolean, after: number | null = null): Promise<Done> {
  const body = String(text ?? "").trim();
  if (!chat(id)) return { error: WHY.unknown_contact };
  if (!body || body.length > 2000) return { error: WHY.bad_body };
  return run(String(shown), "staff_send_reply", { p_contact: id, p_body: body, p_take_over: takeOver === true }, false, async (hub) => {
    if (hub.workspace!.replies !== true) return { error: WHY.replies_off };
    if (after === null || !Number.isFinite(after)) return null;
    const { data, error } = await (await supabaseServer()).from("messages").select("body").eq("workspace_id", hub.workspace!.id).eq("contact_id", id)
      .eq("direction", "out").eq("sent_by_chat", `web:${hub.userId}`).gte("created_at", new Date((after + 1) * 1000).toISOString()).limit(50);
    if (error) return { error: "We couldn't check if that was sent. Please try again.", lost: true };
    return data.some((m) => m.body === body) ? {} : null;
  });
}
// "Finished": the bot takes over in 10 minutes, unless they write again or someone keeps it open
export async function closeChat(shown: string, id: string): Promise<Done> {
  return chat(id) ? run(String(shown), "staff_close_chat", { p_contact: id }) : { error: WHY.unknown_contact };
}
// "Keep open", and "Undo" after "Finished": no countdown, and a goodbye doesn't start one
export async function keepChatOpen(shown: string, id: string): Promise<Done> {
  return chat(id) ? run(String(shown), "staff_keep_open", { p_contact: id }) : { error: WHY.unknown_contact };
}
// "Reopen and reply": back with the team, yours
export async function reopenChat(shown: string, id: string): Promise<Done> {
  return chat(id) ? run(String(shown), "staff_reopen_chat", { p_contact: id }) : { error: WHY.unknown_contact };
}
// How long closed chats show here (owner and admin). Display only: nothing is deleted.
export async function setKeepDays(shown: string, days: number): Promise<Done> {
  return run(String(shown), "staff_set_inbox_keep_days", { p_days: Number(days) }, true);
}
