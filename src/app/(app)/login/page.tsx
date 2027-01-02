import { cookies } from "next/headers";
import { LAST_COOKIE, readLast } from "@/lib/logo";
import { login } from "../actions";
import { Logo } from "../Logo";
import { Submit } from "../Busy";

const MESSAGES: Record<string, string> = {
  bad: "Email or password is wrong. Try again.",
  slow: "Too many tries just now. Wait a few minutes, then try again.",
  link: "That email link didn't work. It may be old, or opened in a different browser. Try logging in, or ask for a new one.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ e?: string; next?: string }> }) {
  const { e, next: nx } = await searchParams;
  const next = nx && /^\/join\/[0-9a-f]{64}$/.test(nx) ? nx : "";
  const biz = next ? null : readLast((await cookies()).get(LAST_COOKIE)?.value); // an invite may be for another business
  return (
    <main className="auth">
      <form className="auth-card" action={login}>
        {biz ? <div className="auth-biz"><img src={biz.logo} alt="" /></div> : <Logo />}
        {next && <input type="hidden" name="next" value={next} />}
        <h1>Log in</h1>
        <p className="sub">Welcome back to {biz ? biz.name : "Kopi Labs"}.</p>
        {e === "confirm" && <div className="info">Check your email to confirm your account, then log in.</div>}
        {e === "saved" && <div className="info">Your new password is saved. Log in with it.</div>}
        {e && MESSAGES[e] && <div className="alert" role="alert">{MESSAGES[e]}</div>}
        <div className="field">
          <label htmlFor="email">Email</label>
          <input className="input" id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input className="input" id="password" name="password" type="password" autoComplete="current-password" required />
        </div>
        <Submit className="btn primary block">Log in</Submit>
        <p className="auth-foot">
          <a href="/forgot">Forgot your password?</a>
        </p>
        <p className="auth-foot">
          New here? <a href={next ? `/signup?next=${encodeURIComponent(next)}` : "/signup"}>Create an account</a>
        </p>
        {biz && <div className="auth-by">Powered by <Logo /></div>}
      </form>
    </main>
  );
}
