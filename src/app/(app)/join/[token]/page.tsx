import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { acceptInvite } from "../../dashboard/team-actions";
import { Logo } from "../../Logo";
import { Submit } from "../../Busy";

export const dynamic = "force-dynamic";

const ROLES: Record<string, string> = { admin: "an admin", front_desk: "front desk", provider: "staff" };
const PROBLEMS: Record<string, string> = {
  revoked: "This invite was cancelled. Ask the business to send you a new one.",
  used: "This invite has already been used.",
  expired: "This invite has expired. Ask the business to send you a new one.",
  not_found: "We couldn't find this invite. Check you copied the whole link.",
  wrong_email: "This invite was sent to a different email. Log out, then log in with the email it was sent to.",
  failed: "That didn't work. Try again.",
};

// Where an invite link lands. Anyone can see which business invited them; only the right email can join.
export default async function JoinPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ m?: string }> }) {
  const { token } = await params;
  const { m } = await searchParams;
  const here = `/join/${token}`;
  if (!/^[0-9a-f]{64}$/.test(token)) redirect("/login");
  const supabase = await supabaseServer();
  const [{ data: prev }, { data: auth }] = await Promise.all([supabase.rpc("team_invite_preview", { p_token: token }), supabase.auth.getUser()]);
  const inv = (prev as { business: string; role: string; email_hint: string; state: string }[] | null)?.[0];
  const problem = m && PROBLEMS[m] ? PROBLEMS[m] : inv && inv.state !== "open" ? PROBLEMS[inv.state] : !inv ? PROBLEMS.not_found : null;
  const next = encodeURIComponent(here);
  return (
    <main className="auth">
      <div className="auth-card">
        <Logo />
        {inv && !problem ? (
          <>
            <h1>Join {inv.business}</h1>
            <p className="sub">You&apos;ve been invited as {ROLES[inv.role] ?? inv.role}. This invite is for {inv.email_hint}.</p>
            {auth.user ? (
              <form action={acceptInvite}>
                <input type="hidden" name="token" value={token} />
                <p className="note" style={{ marginBottom: 12 }}>You&apos;re logged in as {auth.user.email}.</p>
                <Submit className="btn primary block">Join {inv.business}</Submit>
              </form>
            ) : (
              <>
                <a className="btn primary block" href={`/login?next=${next}`}>I have an account: log in</a>
                <p className="auth-foot">New here? <a href={`/signup?next=${next}`}>Create an account</a> with the email this invite was sent to.</p>
              </>
            )}
          </>
        ) : (
          <>
            <h1>Invite link</h1>
            <div className="alert" role="alert">{problem}</div>
            {auth.user && <p className="auth-foot"><a href="/dashboard">Go to your dashboard</a></p>}
          </>
        )}
      </div>
    </main>
  );
}
