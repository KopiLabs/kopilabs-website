import type { ReactNode } from "react";
import { PLAN_NAMES, type Hub, type Vocab, type Workspace } from "@/lib/hub";
import { lookVars, readLook } from "@/lib/calendar-look";
import { logout } from "../actions";
import { Logo } from "../Logo";

type Ready = Extract<Hub, { workspace: Workspace }>;

// Rendered by each dashboard page (not a layout), because layouts are reused after a redirect and would show a stale menu.
// The menu follows the design: a tutor sees less than an owner, a solo practice has Matches, all words come from the vocab.
export function Shell({ hub, v, waiting = 0, active = "today", children }: { hub: Ready; v: Vocab; waiting?: number; active?: "today" | "calendar" | "contacts" | "settings" | "account" | "team" | "reports"; children: ReactNode }) {
  const solo = hub.workspace.type === "solo";
  const tutor = hub.role === "provider";
  const deskOnly = hub.role === "front_desk"; // sees every customer and booking, but not settings, team or money
  const role = solo ? `Solo ${v.provider.toLowerCase()}` : tutor ? v.provider : deskOnly ? "Front desk" : hub.role === "admin" ? "Admin" : "Owner";

  const look = readLook(hub.workspace.look);
  const manager = hub.role === "owner" || hub.role === "admin";
  const later = tutor ? ["Inbox"] : solo ? ["Matches", "Inbox", "Payments"] : ["Leads", "Inbox", "Payments"];
  const link = (id: typeof active, href: string, label: ReactNode) => (
    <a className={`nav${active === id ? " on" : ""}`} href={href} aria-current={active === id ? "page" : undefined}>{label}</a>
  );

  return (
    <div className={`shell themed${look.theme === "plain" ? " plain" : ""}`} style={lookVars(look)}>
      <aside className="side">
        <a className="biz" href="/dashboard">
          <span className="biz-mark" aria-hidden>{hub.workspace.name.trim().split(/\s+/).map((x) => Array.from(x)[0]).slice(0, 2).join("").toUpperCase()}</span>
          <b>{hub.workspace.name}</b>
        </a>
        <h4>Daily</h4>
        {link("today", "/dashboard", <>Today {waiting > 0 && !tutor && <span className="badge">{waiting}</span>}</>)}
        {link("calendar", "/dashboard/calendar", "Calendar")}
        <h4>People</h4>
        {link("contacts", "/dashboard/customers", v.contacts)}
        {manager && !solo && link("team", "/dashboard/team", "Team and access")}
        {manager && (
          <>
            <h4>Insights</h4>
            {link("reports", "/dashboard/reports", "Reports")}
          </>
        )}
        <h4>Business</h4>
        {manager ? link("settings", "/dashboard/settings", "Settings") : link("account", "/dashboard/account", "My settings")}
        <h4>Coming soon</h4>
        {later.map((l) => (
          <span className="nav off" key={l}>{l}</span>
        ))}
        <div className="by"><Logo /></div>
        <form className="me" action={logout}>
          <div>
            <b>{hub.email}</b>
            <span>{role}{!tutor && !deskOnly && ` · ${PLAN_NAMES[hub.workspace.plan]}`}</span>
          </div>
          <button className="btn" type="submit">Log out</button>
        </form>
      </aside>
      <div className="main">{children}</div>
    </div>
  );
}
