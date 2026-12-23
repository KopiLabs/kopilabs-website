"use server";
// Staff account actions. Messages shown to people come from fixed codes, never from raw error text.
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { supabaseOnce, supabaseServer } from "@/lib/supabase";
import { INDUSTRY_IDS } from "@/lib/industries";
import { BUSINESS_COOKIE, BUSINESS_COOKIE_SET, myBusinesses } from "@/lib/hub";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Where the links in Supabase emails come back to. Supabase only follows addresses on its allowed Redirect URLs list.
// Only an invite link may be followed after logging in; anything else goes to the dashboard.
const nextQuery = (f: FormData) => { const n = afterLogin(f); return n === "/dashboard" ? "" : `&next=${encodeURIComponent(n)}`; };
const afterLogin = (f: FormData) => { const n = String(f.get("next") ?? ""); return /^\/join\/[0-9a-f]{64}$/.test(n) ? n : "/dashboard"; };
const confirmUrl = async (next: string) => `${(await headers()).get("origin")}/auth/confirm?next=${next}`;

export async function login(formData: FormData) {
  const email = str(formData, "email");
  const password = String(formData.get("password") ?? "");
  if (!EMAIL.test(email) || !password) redirect("/login?e=bad");
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error?.code === "email_not_confirmed") redirect("/login?e=confirm");
  if (error?.code === "over_request_rate_limit") redirect("/login?e=slow");
  if (error) redirect(`/login?e=bad${nextQuery(formData)}`);
  (await cookies()).delete(BUSINESS_COOKIE); // someone with several businesses is asked which one at every login
  redirect(afterLogin(formData));
}

export async function signup(formData: FormData) {
  const email = str(formData, "email");
  const password = String(formData.get("password") ?? "");
  if (!EMAIL.test(email)) redirect("/signup?e=email");
  if (password.length < 8) redirect("/signup?e=short");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: await confirmUrl(afterLogin(formData)) } });
  if (error?.code === "over_email_send_rate_limit" || error?.code === "over_request_rate_limit") redirect("/signup?e=slow");
  if (error?.code === "weak_password") redirect("/signup?e=weak");
  if (error) redirect("/signup?e=failed");
  // With email confirmation switched on there is no session yet: ask them to check their inbox.
  if (!data.session) redirect(`/login?e=confirm${nextQuery(formData)}`);
  redirect(afterLogin(formData));
}

// Always answers the same way, so nobody can use this to find out who has an account.
export async function sendReset(formData: FormData) {
  const email = str(formData, "email");
  if (!EMAIL.test(email)) redirect("/forgot?e=email");
  // supabaseOnce: the link must also work in another browser or on a phone, so nothing is remembered in this one.
  const { error } = await supabaseOnce().auth.resetPasswordForEmail(email, { redirectTo: `${(await headers()).get("origin")}/reset` });
  if (error?.code === "over_email_send_rate_limit" || error?.code === "over_request_rate_limit") redirect("/forgot?e=slow");
  redirect("/forgot?sent=1");
}

// Returns a fixed code for the form to explain, or goes to the dashboard.
// From an email link the key comes with the form, and it wins over whoever is logged in here: the link says whose password it is.
export async function setPassword(_: { e: string } | null, formData: FormData): Promise<{ e: string } | null> {
  const password = String(formData.get("password") ?? "");
  const access_token = str(formData, "access");
  const refresh_token = str(formData, "refresh");
  if (password.length < 8) return { e: "short" };
  const supabase = access_token ? supabaseOnce() : await supabaseServer();
  if (access_token) {
    const { error } = await supabase.auth.setSession({ access_token, refresh_token });
    if (error) return { e: "link" };
  }
  const { error } = await supabase.auth.updateUser({ password });
  if (error?.code === "same_password") return { e: "same" };
  if (error?.code === "weak_password") return { e: "weak" };
  if (error) return { e: "failed" };
  if (access_token) {
    // Only now log this browser in, as the person whose password was just set.
    const { data } = await supabase.auth.getSession();
    const saved = data.session && (await (await supabaseServer()).auth.setSession(data.session));
    if (!saved || saved.error) redirect("/login?e=saved");
    (await cookies()).delete(BUSINESS_COOKIE);
  }
  redirect("/dashboard");
}

export async function logout() {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  (await cookies()).delete(BUSINESS_COOKIE);
  redirect("/login");
}

// "Which business?": opens the one they pressed, if it is theirs.
export async function openBusiness(formData: FormData) {
  const id = str(formData, "id");
  if (!(await myBusinesses()).list.some((x) => x.workspace.id === id)) redirect("/dashboard/choose");
  (await cookies()).set(BUSINESS_COOKIE, id, BUSINESS_COOKIE_SET);
  redirect("/dashboard");
}

export async function createBusiness(formData: FormData) {
  const name = str(formData, "name");
  const type = str(formData, "type") === "solo" ? "solo" : "business";
  const template = INDUSTRY_IDS.includes(str(formData, "template")) ? str(formData, "template") : "general";
  if (name.length < 2 || name.length > 80) redirect("/dashboard?e=name");
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("create_workspace", { p_name: name, p_type: type, p_template: template });
  if (error) redirect("/dashboard?e=failed");
  redirect("/dashboard/settings"); // straight to the setup checklist
}
