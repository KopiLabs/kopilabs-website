import { redirect } from "next/navigation";
import { getHub, ROLE_NAMES, teamOf, vocab } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { changeRole, removeMember, revokeInvite } from "../team-actions";
import { Shell } from "../Shell";
import { InviteForm } from "./ui";

export const dynamic = "force-dynamic";

const FLASH: Record<string, [string, boolean]> = {
  role_changed: ["Role changed.", true], removed: ["Access removed.", true], invite_cancelled: ["Invite cancelled.", true],
  owner_only: ["Only the owner can do that to an admin.", false], owner_locked: ["The owner can't be changed or removed.", false],
  self: ["You can't do that to yourself.", false], denied: ["Only the owner or an admin can do that.", false], failed: ["That didn't work. Refresh and try again.", false],
};
// What each role can do. Read only: the roles are fixed, so nobody can build a role that breaks the rules.
const CHART: { what: string; owner: string; admin: string; front_desk: string; provider: string }[] = [
  { what: "See customers", owner: "All", admin: "All", front_desk: "All", provider: "Their own" },
  { what: "Edit customers and add notes", owner: "Yes", admin: "Yes", front_desk: "Yes", provider: "Their own" },
  { what: "Make, move and cancel bookings", owner: "Yes", admin: "Yes", front_desk: "Yes", provider: "Their own" },
  { what: "Customer documents", owner: "Yes", admin: "Yes", front_desk: "Yes", provider: "No" },
  { what: "Delete customers", owner: "Yes", admin: "Yes", front_desk: "No", provider: "No" },
  { what: "Settings, services and prices", owner: "Yes", admin: "Yes", front_desk: "No", provider: "No" },
  { what: "Invite and remove people", owner: "Yes", admin: "Staff and front desk", front_desk: "No", provider: "No" },
  { what: "Admins and billing", owner: "Yes", admin: "No", front_desk: "No", provider: "No" },
];
const initials = (s: string) => s.slice(0, 2).toUpperCase();
const when = (iso: string, tz: string) => new Intl.DateTimeFormat("en-SG", { timeZone: tz, day: "numeric", month: "short" }).format(new Date(iso));

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin") || hub.workspace.type === "solo") redirect("/dashboard");
  const w = hub.workspace, v = vocab(w), isOwner = hub.role === "owner";
  const supabase = await supabaseServer();
  const [team, prov, inv] = await Promise.all([
    teamOf(w),
    supabase.from("providers").select("id,name,user_id,active").eq("workspace_id", w.id).order("name"),
    supabase.from("team_invites").select("id,email,role,provider_id,expires_at").eq("workspace_id", w.id).is("accepted_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }),
  ]);
  const providers = (prov.data ?? []) as { id: string; name: string; user_id: string | null; active: boolean }[];
  const invites = (inv.data ?? []) as { id: string; email: string; role: string; provider_id: string | null; expires_at: string }[];
  const tutorFor = (uid: string) => providers.find((p) => p.user_id === uid);
  const claimed = new Set(invites.map((i) => i.provider_id).filter(Boolean));
  const free = providers.filter((p) => p.active && !p.user_id && !claimed.has(p.id)).map((p) => ({ id: p.id, name: p.name }));
  const canEdit = (r: string, uid: string) => uid !== hub.userId && r !== "owner" && (isOwner || r !== "admin");
  const flash = m ? FLASH[m] : undefined;

  return (
    <Shell hub={hub} v={v} active="team">
      <div className="top"><h1>Team and access</h1><span className="date">{team.length} {team.length === 1 ? "person" : "people"}</span></div>
      <div className="content">
        {flash && <div className={flash[1] ? "ok-bar" : "alert-bar"} role="status">{flash[0]}</div>}
        <div className="grid">
          <div className="cust-col">
            <section className="panel">
              <header><span>People</span><span className="note">Everyone who can sign in</span></header>
              <div className="rows">
                {team.map((t) => {
                  const tutor = tutorFor(t.user_id), editable = canEdit(t.role, t.user_id);
                  return (
                    <div className="person" key={t.user_id}>
                      <span className="av">{initials(t.email)}</span>
                      <div className="who">
                        <b>{t.email}{t.user_id === hub.userId && <span className="note"> (you)</span>}</b>
                        <p className="note">{t.role === "provider" ? (tutor ? `Linked to ${tutor.name}` : "Not linked to a " + v.provider.toLowerCase() + " yet") : t.role === "owner" ? "Owns the business" : ""}</p>
                      </div>
                      {editable ? (
                        <form action={changeRole} className="rolepick">
                          <input type="hidden" name="user" value={t.user_id} />
                          <select className="input" name="role" defaultValue={t.role} aria-label={`Role for ${t.email}`}>
                            {isOwner && <option value="admin">Admin</option>}
                            {(isOwner || t.role !== "admin") && <option value="front_desk">Front desk</option>}
                            <option value="provider">Staff</option>
                          </select>
                          <button className="btn sm" type="submit">Save</button>
                        </form>
                      ) : <span className={`tag${t.role === "owner" ? " teal" : ""}`}>{ROLE_NAMES[t.role]}</span>}
                      {editable && (
                        <details className="confirm">
                          <summary className="btn sm danger">Remove</summary>
                          <div className="confirm-box">
                            <p><b>Remove {t.email}?</b></p>
                            <p className="note">They lose access straight away. Their notes and bookings stay. They can be invited again later.</p>
                            <form action={removeMember}><input type="hidden" name="user" value={t.user_id} /><button className="btn sm danger" type="submit">Yes, remove access</button></form>
                          </div>
                        </details>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {invites.length > 0 && (
              <section className="panel">
                <header><span>Waiting to join</span><span className="note">{invites.length}</span></header>
                <div className="rows">
                  {invites.map((i) => (
                    <div className="person" key={i.id}>
                      <span className="av">{initials(i.email)}</span>
                      <div className="who"><b>{i.email}</b><p className="note">{ROLE_NAMES[i.role as keyof typeof ROLE_NAMES]} · link expires {when(i.expires_at, w.timezone)}</p></div>
                      {(isOwner || i.role !== "admin") && (
                        <form action={revokeInvite}><input type="hidden" name="invite" value={i.id} /><button className="btn sm" type="submit">Cancel invite</button></form>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="panel">
              <header><span>What each role can do</span></header>
              <div className="chartwrap">
                <table className="tbl rolechart">
                  <thead><tr><th></th><th>Owner</th><th>Admin</th><th>Front desk</th><th>Staff</th></tr></thead>
                  <tbody>
                    {CHART.map((r) => (
                      <tr key={r.what}><td>{r.what}</td>{[r.owner, r.admin, r.front_desk, r.provider].map((c, i) => <td key={i} className={c === "No" ? "no" : ""}>{c}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <div className="cust-col">
            <section className="panel">
              <header><span>Invite someone</span></header>
              <InviteForm canInviteAdmin={isOwner} tutors={free} tutorWord={v.provider} />
            </section>
          </div>
        </div>
      </div>
    </Shell>
  );
}
