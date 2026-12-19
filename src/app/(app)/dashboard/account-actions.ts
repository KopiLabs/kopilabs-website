"use server";
// "My settings": things a person changes about their own login. Runs as the signed-in person.
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { getHub } from "@/lib/hub";

export async function changePassword(f: FormData) {
  const current = String(f.get("current") ?? ""), next = String(f.get("next") ?? ""), again = String(f.get("again") ?? "");
  const back = (code: string): never => redirect(`/dashboard/account?m=${code}`);
  if (!current || !next) back("pw_empty");
  if (next.length < 8) back("pw_short");
  if (next !== again) back("pw_match");
  if (next === current) back("pw_same");
  const hub = await getHub();
  const supabase = await supabaseServer();
  // Ask for the current password first, so someone at an unlocked screen can't take over the account.
  const check = await supabase.auth.signInWithPassword({ email: hub.email, password: current });
  if (check.error) back(check.error.code === "over_request_rate_limit" ? "pw_slow" : "pw_wrong");
  const { error } = await supabase.auth.updateUser({ password: next });
  back(error?.code === "same_password" ? "pw_same" : error ? "pw_failed" : "pw_saved");
}
