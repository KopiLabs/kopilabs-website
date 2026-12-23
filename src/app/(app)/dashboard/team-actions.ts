"use server";
// Team and access: invite people with a link, change a role, remove access. The database decides who may do what
// (owner and admin only; admins are the owner's to manage) and refuses with a coded hint that we turn into a plain sentence.
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { BUSINESS_COOKIE, getHub } from "@/lib/hub";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const done = (code: string): never => redirect(`/dashboard/team?m=${code}`);

export type InviteState = { link?: string; email?: string; error?: string } | null;
const INVITE_ERRORS: Record<string, string> = {
  bad_email: "That email doesn't look right.", already_member: "That person is already on your team.",
  owner_only: "Only the owner can invite an admin.", bad_role: "Pick a role first.", bad_provider: "That staff profile already has a login, or it no longer exists.",
  too_many: "You have too many open invites. Cancel some first.", not_allowed: "Only the owner or an admin can invite people.", solo: "A solo business has no team.",
};

export async function createInvite(_prev: InviteState, f: FormData): Promise<InviteState> {
  const hub = await getHub();
  if (!hub.workspace) return { error: "Something went wrong. Refresh and try again." };
  const email = str(f, "email"), role = str(f, "role"), provider = str(f, "provider");
  if (!["admin", "front_desk", "provider"].includes(role)) return { error: INVITE_ERRORS.bad_role, email };
  if (provider && !UUID.test(provider)) return { error: INVITE_ERRORS.bad_provider, email };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("create_team_invite", { p_workspace: hub.workspace.id, p_email: email, p_role: role, p_provider: provider || null });
  if (error || typeof data !== "string") return { error: INVITE_ERRORS[(error as { hint?: string } | null)?.hint ?? ""] ?? "That didn't work. Try again.", email };
  const h = await headers();
  const origin = h.get("origin") ?? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  return { link: `${origin}/join/${data}`, email: email.toLowerCase() };
}

const ROLE_ERRORS: Record<string, string> = {
  owner_only: "owner_only", owner_locked: "owner_locked", self: "self", not_member: "failed", not_allowed: "denied", bad_role: "failed",
};
export async function changeRole(f: FormData) {
  const hub = await getHub(), user = str(f, "user"), role = str(f, "role");
  if (!hub.workspace || !UUID.test(user)) done("failed");
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("set_member_role", { p_workspace: hub.workspace!.id, p_user: user, p_role: role });
  done(error ? ROLE_ERRORS[(error as { hint?: string }).hint ?? ""] ?? "failed" : "role_changed");
}

export async function removeMember(f: FormData) {
  const hub = await getHub(), user = str(f, "user");
  if (!hub.workspace || !UUID.test(user)) done("failed");
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("remove_member", { p_workspace: hub.workspace!.id, p_user: user });
  done(error ? ROLE_ERRORS[(error as { hint?: string }).hint ?? ""] ?? "failed" : "removed");
}

export async function revokeInvite(f: FormData) {
  const id = str(f, "invite");
  if (!UUID.test(id)) done("failed");
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("revoke_team_invite", { p_invite: id });
  done(error ? ROLE_ERRORS[(error as { hint?: string }).hint ?? ""] ?? "failed" : "invite_cancelled");
}

// Used by the join page, for someone who is logged in and opened an invite link.
export async function acceptInvite(f: FormData) {
  const token = str(f, "token");
  if (!/^[0-9a-f]{64}$/.test(token)) redirect("/dashboard");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("accept_team_invite", { p_token: token });
  if (!error && (data === "joined" || data === "already_member")) {
    (await cookies()).delete(BUSINESS_COOKIE); // with another business already, ask which one to open: the new one is now in the list
    redirect("/dashboard");
  }
  redirect(`/join/${token}?m=${error ? "failed" : data}`);
}
