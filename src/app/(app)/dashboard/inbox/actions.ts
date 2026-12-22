"use server";
// The Inbox's buttons. Each runs as the signed-in person, in their own business: the business comes from their login, never from
// the page, and the database checks the role again (kopilabs-website#52). A refusal comes back as words for the page to show.
import { revalidatePath } from "next/cache";
import { getHub } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";

export type Done = { error?: string };
const UUID = /^[0-9a-f-]{36}$/i;
const WHY: Record<string, string> = {
  not_allowed: "You can't do that here.",
  unknown_contact: "That chat isn't here any more.",
  bad_body: "A reply can be 1 to 2000 characters.",
  chat_ended: "This chat is closed, so the bot is answering them. Reopen it to reply.",
  someone_else: "Someone else is replying to this parent. Take over to reply.",
  bad_days: "Pick one of the times in the list.",
};

async function run(fn: string, args: Record<string, unknown>, managers = false): Promise<Done> {
  const hub = await getHub();
  if (!hub.workspace || hub.role === "provider" || (managers && hub.role !== "owner" && hub.role !== "admin")) return { error: WHY.not_allowed };
  const db = await supabaseServer();
  const { error } = await db.rpc(fn, { p_workspace: hub.workspace.id, ...args });
  revalidatePath("/dashboard/inbox");
  return error ? { error: (error.hint && WHY[error.hint]) || "That didn't work. Please try again." } : {};
}
const chat = (id: string) => (UUID.test(String(id)) ? id : null);

// takeOver: the reply also takes the chat from whoever has it
export async function sendReply(id: string, text: string, takeOver: boolean): Promise<Done> {
  const body = String(text ?? "").trim();
  if (!chat(id)) return { error: WHY.unknown_contact };
  if (!body || body.length > 2000) return { error: WHY.bad_body };
  return run("staff_send_reply", { p_contact: id, p_body: body, p_take_over: takeOver === true });
}
// "Finished": the bot takes over in 10 minutes, unless they write again or someone keeps it open
export async function closeChat(id: string): Promise<Done> {
  return chat(id) ? run("staff_close_chat", { p_contact: id }) : { error: WHY.unknown_contact };
}
// "Keep open", and "Undo" after "Finished": no countdown, and a goodbye doesn't start one
export async function keepChatOpen(id: string): Promise<Done> {
  return chat(id) ? run("staff_keep_open", { p_contact: id }) : { error: WHY.unknown_contact };
}
// "Reopen and reply": back with the team, yours
export async function reopenChat(id: string): Promise<Done> {
  return chat(id) ? run("staff_reopen_chat", { p_contact: id }) : { error: WHY.unknown_contact };
}
// How long closed chats show here (owner and admin). Display only: nothing is deleted.
export async function setKeepDays(days: number): Promise<Done> {
  return run("staff_set_inbox_keep_days", { p_days: Number(days) }, true);
}
