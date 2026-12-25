import { supabaseServer } from "@/lib/supabase";
import { Logo } from "../Logo";
import { ResetForm } from "./ResetForm";

export const dynamic = "force-dynamic";

export default async function ResetPage() {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  return (
    <main className="auth">
      <div className="auth-card">
        <Logo />
        <ResetForm signedInAs={data.user?.email ?? ""} />
      </div>
    </main>
  );
}
