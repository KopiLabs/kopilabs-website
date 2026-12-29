import { signup } from "../actions";
import { Logo } from "../Logo";
import { Submit } from "../Busy";

const MESSAGES: Record<string, string> = {
  email: "That email doesn't look right.",
  short: "Pick a password with at least 8 characters.",
  slow: "We can't send more emails right now. Please try again in about an hour.",
  weak: "That password is too easy to guess. Try a longer one.",
  failed: "We couldn't create that account. Try a different email, or log in if you already have one.",
};

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ e?: string; next?: string }> }) {
  const { e, next: nx } = await searchParams;
  const next = nx && /^\/join\/[0-9a-f]{64}$/.test(nx) ? nx : "";
  return (
    <main className="auth">
      <form className="auth-card" action={signup}>
        <Logo />
        {next && <input type="hidden" name="next" value={next} />}
        <h1>Create your account</h1>
        <p className="sub">Next you'll set up your business or your own practice.</p>
        {e && MESSAGES[e] && <div className="alert" role="alert">{MESSAGES[e]}</div>}
        <div className="field">
          <label htmlFor="email">Email</label>
          <input className="input" id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input className="input" id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
          <span className="note">At least 8 characters.</span>
        </div>
        <Submit className="btn primary block">Create account</Submit>
        <p className="auth-foot">
          Already have one? <a href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"}>Log in</a>
        </p>
      </form>
    </main>
  );
}
