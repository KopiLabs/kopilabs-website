import { clock } from "@/lib/clock";
import { getHub, ROLE_NAMES, vocab } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { changePassword } from "../account-actions";
import { Shell } from "../Shell";
import { Submit } from "../../Busy";

export const dynamic = "force-dynamic";

const WEEK: [number, string][] = [[1, "Monday"], [2, "Tuesday"], [3, "Wednesday"], [4, "Thursday"], [5, "Friday"], [6, "Saturday"], [0, "Sunday"]];
const CAN: Record<string, string[]> = {
  owner: ["Everything in the business, including billing", "Add and remove admins", "Change settings, services, prices and the team"],
  admin: ["Everything except billing", "Manage the team, services and prices", "See and edit every customer and booking"],
  front_desk: ["See and edit every customer", "Make, move and cancel any booking", "Add notes, follow-ups and documents", "Reply to customers who need a person", "Not allowed: settings, team, prices, money or deleting customers"],
  provider: ["See your own schedule and your own customers", "Mark bookings as attended or no-show", "Add notes and follow-ups, and edit your customers' details", "Not allowed: other people's customers, settings or documents"],
};
const FLASH: Record<string, [string, boolean]> = {
  pw_saved: ["Password changed.", true], pw_empty: ["Fill in your current and new password.", false], pw_short: ["The new password needs at least 8 characters.", false],
  pw_match: ["The two new passwords don't match.", false], pw_same: ["Pick a password you haven't used just now.", false],
  pw_wrong: ["Your current password is wrong.", false], pw_slow: ["Too many tries just now. Wait a few minutes.", false], pw_failed: ["That didn't save. Try again.", false],
};

// Everything here is about the person signed in, so every role (owner, admin, front desk, staff) can open it.
export default async function AccountPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  const hub = await getHub();
  if (!hub.workspace) return null;
  const w = hub.workspace, v = vocab(w);
  const supabase = await supabaseServer();
  const flash = m ? FLASH[m] : undefined;

  // A staff login linked to a tutor sees that tutor's profile (read only; the owner or an admin changes it).
  let profile: { name: string; services: string[]; hours: string[] } | null = null;
  if (hub.role === "provider") {
    const { data: p } = await supabase.from("providers").select("id,name").eq("workspace_id", w.id).eq("user_id", hub.userId).maybeSingle();
    if (p) {
      const [links, rules] = await Promise.all([
        supabase.from("provider_services").select("service:services(name)").eq("provider_id", p.id),
        supabase.from("availability_rules").select("weekday,start_time,end_time").eq("provider_id", p.id).order("start_time"),
      ]);
      const hours = WEEK.flatMap(([d, label]) => {
        const text = ((rules.data ?? []) as { weekday: number; start_time: string; end_time: string }[]).filter((r) => r.weekday === d).map((r) => `${clock(r.start_time)} to ${clock(r.end_time)}`).join(", ");
        return text ? [`${label}: ${text}`] : [];
      });
      const services = ((links.data ?? []) as unknown as { service: { name: string } | null }[]).map((l) => l.service?.name).filter((x): x is string => !!x);
      profile = { name: p.name, services, hours };
    }
  }

  return (
    <Shell hub={hub} v={v} active="account">
      <div className="top"><h1>My settings</h1></div>
      <div className="content narrow">
        {flash && <div className={flash[1] ? "ok-bar" : "alert-bar"} role="status">{flash[0]}</div>}

        <section className="panel">
          <header><span>Your account</span></header>
          <dl className="pbody facts plain">
            <div><dt>Email</dt><dd>{hub.email}</dd></div>
            <div><dt>Role</dt><dd>{ROLE_NAMES[hub.role]}</dd></div>
            <div><dt>Business</dt><dd>{w.name}</dd></div>
          </dl>
        </section>

        <section className="panel">
          <header><span>What you can do</span></header>
          <ul className="pbody can">
            {CAN[hub.role].map((c) => <li key={c} className={c.startsWith("Not allowed") ? "no" : ""}>{c}</li>)}
          </ul>
        </section>

        {hub.role === "provider" && (
          <section className="panel">
            <header><span>Your {v.provider.toLowerCase()} profile</span></header>
            <div className="pbody">
              {profile ? (
                <>
                  <p><b>{profile.name}</b></p>
                  <p className="note">{profile.services.length ? `You do: ${profile.services.join(", ")}` : "No services chosen yet."}</p>
                  {profile.hours.length > 0 ? <ul className="can plain">{profile.hours.map((h) => <li key={h}>{h}</li>)}</ul> : <p className="note">No working hours set yet.</p>}
                </>
              ) : (
                <p className="note">Your login isn&apos;t linked to a {v.provider.toLowerCase()} yet, so you can&apos;t be booked. Ask the owner or an admin.</p>
              )}
              <p className="note">To change your services or hours, ask the owner or an admin.</p>
            </div>
          </section>
        )}

        <section className="panel">
          <header><span>Change password</span></header>
          <form action={changePassword} className="pbody stack">
            <label className="note">Current password<input className="input" name="current" type="password" autoComplete="current-password" required /></label>
            <label className="note">New password (at least 8 characters)<input className="input" name="next" type="password" autoComplete="new-password" minLength={8} required /></label>
            <label className="note">New password again<input className="input" name="again" type="password" autoComplete="new-password" minLength={8} required /></label>
            <div><Submit className="btn primary">Change password</Submit></div>
          </form>
        </section>
      </div>
    </Shell>
  );
}
