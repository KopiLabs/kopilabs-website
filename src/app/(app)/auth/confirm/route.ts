import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase";

// Where the sign-up and password-reset email links land. It swaps the one-time code for a signed-in session.
// Only the addresses below are ever followed (the reset page, an invite link, the dashboard), so a crafted link cannot send someone elsewhere.
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const n = q.get("next") ?? "";
  const next = n === "/reset" ? "/reset" : /^\/join\/[0-9a-f]{64}$/.test(n) ? n : "/dashboard";
  const code = q.get("code");
  if (code) {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) redirect(next);
  }
  redirect("/login?e=link");
}
