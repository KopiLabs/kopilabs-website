// Who changed what, and when. Owner and admin only. The database records which fields changed, never their values.
import { redirect } from "next/navigation";
import { getHub, teamOf, vocab } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { Shell } from "../../Shell";
import { Head } from "../head";

export const dynamic = "force-dynamic";

const PER_PAGE = 50;
const GROUPS = {
  all: ["Everything", null],
  people: ["Customers", ["contacts", "leads"]],
  bookings: ["Bookings", ["bookings"]],
  setup: ["Settings and team", ["availability_exceptions", "availability_rules", "channels", "closed_days", "custom_fields", "faq", "members", "provider_services", "providers", "services", "team_invites", "tutor_profiles", "workspaces"]],
} as const;
const WHAT: Record<string, string> = {
  availability_exceptions: "a day off", availability_rules: "working hours", bookings: "a booking", channels: "the chat bot",
  closed_days: "a closed day", contacts: "a customer record", custom_fields: "a customer field", faq: "an FAQ", leads: "an enquiry",
  members: "a team member", provider_services: "who offers a service", providers: "a staff profile", services: "a service",
  team_invites: "a team invite", tutor_profiles: "a public profile", workspaces: "business settings",
};
const VERB = { insert: "Added", update: "Changed", delete: "Deleted" } as const;
type Entry = { id: number; table_name: string; row_id: string | null; action: keyof typeof VERB; actor: string | null; changed: string[]; at: string };

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ show?: string; page?: string }> }) {
  const q = await searchParams;
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) redirect("/dashboard");
  const w = hub.workspace, v = vocab(w);
  const show = q.show && q.show in GROUPS ? (q.show as keyof typeof GROUPS) : "all";
  const page = Math.min(Math.max(1, Math.floor(Number(q.page)) || 1), 200);
  const db = await supabaseServer();

  let query = db.from("audit_log").select("id,table_name,row_id,action,actor,changed,at").eq("workspace_id", w.id);
  const tables = GROUPS[show][1];
  if (tables) query = query.in("table_name", [...tables]);
  const from = (page - 1) * PER_PAGE;
  const [{ data, error }, team] = await Promise.all([query.order("at", { ascending: false }).order("id", { ascending: false }).range(from, from + PER_PAGE), teamOf(w)]);
  const rows = ((data ?? []) as Entry[]).slice(0, PER_PAGE), more = (data?.length ?? 0) > PER_PAGE;

  // put a name to the records that still exist
  const names = new Map<string, string>();
  await Promise.all(([["contacts", "name"], ["services", "name"], ["providers", "name"], ["bookings", "student_name"]] as const).map(async ([table, column]) => {
    const ids = [...new Set(rows.filter((r) => r.table_name === table && r.row_id).map((r) => r.row_id!))];
    if (!ids.length) return;
    const found = await db.from(table).select(`id,${column}`).eq("workspace_id", w.id).in("id", ids);
    for (const x of (found.data ?? []) as unknown as Record<string, string>[]) names.set(x.id, x[column]);
  }));

  const who = (uid: string | null) => (!uid ? "Bot or website" : uid === hub.userId ? "You" : (team.find((t) => t.user_id === uid)?.email ?? "A former teammate"));
  const when = new Intl.DateTimeFormat("en-SG", { timeZone: w.timezone, day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
  const fields = (list: string[]) => list.filter((c) => c !== "updated_at").map((c) => c.replace(/_(id|at)$/, "").replace(/_/g, " ")).join(", ");
  const href = (p: number, s: string = show) => `/dashboard/settings/activity?show=${s}${p > 1 ? `&page=${p}` : ""}`;

  return (
    <Shell hub={hub} v={v} active="settings">
      <div className="top"><a className="crumb" href="/dashboard/settings">Settings</a><span className="crumb-sep" aria-hidden>›</span><h1>Activity log</h1></div>
      <div className="content">
        <Head sign="activity" title="Activity log" line="Who changed what, and when." />
        <nav className="pills" aria-label="Show">
          {Object.entries(GROUPS).map(([k, [label]]) => <a key={k} href={href(1, k)} aria-pressed={k === show}>{label}</a>)}
        </nav>
        <section className="panel">
          {error ? <div className="empty"><h3>The log didn&apos;t load</h3><p>Try again in a moment.</p></div>
            : rows.length === 0 ? <div className="empty"><h3>Nothing here yet</h3><p>Changes made from now on show up here.</p></div> : (
              <div className="scroll">
                <table className="tbl log">
                  <thead><tr><th>When</th><th>Who</th><th>What happened</th><th>Fields changed</th></tr></thead>
                  <tbody>{rows.map((r) => {
                    const name = r.row_id ? names.get(r.row_id) : undefined;
                    return (
                      <tr key={r.id}>
                        <td>{when.format(new Date(r.at))}</td>
                        <td>{who(r.actor)}</td>
                        <td>{VERB[r.action]} {WHAT[r.table_name] ?? r.table_name}{name && <> · {r.table_name === "contacts" ? <a href={`/dashboard/customers/${r.row_id}`}>{name}</a> : <b>{name}</b>}</>}</td>
                        <td className="sub">{r.action === "update" ? fields(r.changed) : ""}</td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
            )}
        </section>
        {(page > 1 || more) && (
          <nav className="pills" aria-label="Pages">
            {page > 1 && <a href={href(page - 1)}>Newer</a>}
            {more && <a href={href(page + 1)}>Older</a>}
          </nav>
        )}
      </div>
    </Shell>
  );
}
