import type { ReactNode } from "react";
import { PLAN_NAMES, type Hub, type Vocab, type Workspace } from "@/lib/hub";
import { lookVars, readLook } from "@/lib/calendar-look";
import { logoUrl } from "@/lib/logo";
import { logout } from "../actions";
import { LastBusiness } from "./LastBusiness";
import { Logo } from "../Logo";
import { SameBusiness } from "./SameBusiness";
import { Submit } from "../Busy";

type Ready = Extract<Hub, { workspace: Workspace }>;

// One small line icon per menu item, so pages don't read like the headings above them.
const ICONS: Record<string, string> = {
  switch: "M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4",
  today: "M3 11 12 4l9 7M5 10v10h14V10M10 20v-6h4v6",
  calendar: "M8 2v4M16 2v4M3 9h18M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z",
  contacts: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M16 3.5a4 4 0 0 1 0 7M18.5 14.5A6 6 0 0 1 22 20v1",
  team: "M12 3 4 6v6c0 4.5 3.3 7.8 8 9 4.7-1.2 8-4.5 8-9V6l-8-3ZM9 12l2 2 4-4",
  reports: "M4 20h16M7 16v-5M12 16V5M17 16V9",
  settings: "M4 7h9M19 7h1M4 17h1M11 17h9M16 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8 20a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  account: "M4 7h9M19 7h1M4 17h1M11 17h9M16 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8 20a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  invoices: "M6 3h9l4 4v14H6V3ZM14 3v5h5M9 12h7M9 16h7",
  Leads: "M3 4h18l-7 9v6l-4 2v-8L3 4Z",
  Matches: "M3 4h18l-7 9v6l-4 2v-8L3 4Z",
  inbox: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z",
  Inbox: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z",
  payments: "M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM2 10h20M6 15h4",
  Payments: "M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM2 10h20M6 15h4",
};
const Icon = ({ of }: { of: string }) => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ICONS[of]} /></svg>
);

// Rendered by each dashboard page (not a layout), because layouts are reused after a redirect and would show a stale menu.
// The menu follows the design: a tutor sees less than an owner, a solo practice has Matches, all words come from the vocab.
export function Shell({ hub, v, waiting = 0, active = "today", children }: { hub: Ready; v: Vocab; waiting?: number; active?: "today" | "inbox" | "calendar" | "contacts" | "settings" | "account" | "team" | "reports" | "invoices" | "payments"; children: ReactNode }) {
  const solo = hub.workspace.type === "solo";
  const tutor = hub.role === "provider";
  const deskOnly = hub.role === "front_desk"; // sees every customer and booking, but not settings, team or money
  const role = solo ? `Solo ${v.provider.toLowerCase()}` : tutor ? v.provider : deskOnly ? "Front desk" : hub.role === "admin" ? "Admin" : "Owner";

  const look = readLook(hub.workspace.look);
  const logo = logoUrl(hub.workspace.id, hub.workspace.branding);
  const manager = hub.role === "owner" || hub.role === "admin";
  const later = tutor ? [] : solo ? ["Matches"] : ["Leads"]; // Payments is live for owner and admin
  const link = (id: typeof active, href: string, label: ReactNode) => (
    <a className={`nav${active === id ? " on" : ""}`} href={href} aria-current={active === id ? "page" : undefined}>{active === id && <i className="nav-bg" aria-hidden />}<Icon of={id} />{label}</a>
  );

  return (
    <div className={`shell themed${look.theme === "plain" ? " plain" : ""}`} style={lookVars(look)}>
      <a className="skip" href="#main">Skip to content</a>
      {hub.many && <SameBusiness id={hub.workspace.id} />}
      <LastBusiness logo={logo ? (hub.workspace.branding as { logo: string }).logo : null} name={hub.workspace.name} />
      <aside className="side">
        <a className="biz" href="/dashboard">
          <span className="biz-mark" aria-hidden>{logo ? <img src={logo} alt="" /> : hub.workspace.name.trim().split(/\s+/).map((x) => Array.from(x)[0]).slice(0, 2).join("").toUpperCase()}</span>
          <b>{hub.workspace.name}</b>
        </a>
        {/* phones only: the menu stays folded until asked for. A checkbox needs no script. */}
        <input type="checkbox" id="menu-open" className="menu-box" aria-label="Show menu" />
        <label htmlFor="menu-open" className="menu-btn">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          Menu{waiting > 0 && !tutor && <span className="badge">{waiting}</span>}
        </label>
        {hub.many && <a className="nav" href="/dashboard/choose"><Icon of="switch" />Switch business</a>}
        <h4>Daily</h4>
        {link("today", "/dashboard", "Today")}
        {/* waiting: the chats waiting for a reply, counted by Today and the Inbox (the pages that read them) */}
        {!tutor && link("inbox", "/dashboard/inbox", <>Inbox {waiting > 0 && <span className="badge">{waiting}</span>}</>)}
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
        {manager && link("invoices", "/dashboard/invoices", "Invoices")}
        {manager && link("payments", "/dashboard/payments", "Payments")}
        {manager ? link("settings", "/dashboard/settings", "Settings") : link("account", "/dashboard/account", "My settings")}
        {later.length > 0 && <h4>Coming soon</h4>}
        {later.map((l) => (
          <span className="nav off" key={l}><Icon of={l} />{l}</span>
        ))}
        <div className="by"><Logo /></div>
        <form className="me" action={logout}>
          <div>
            <b>{hub.email}</b>
            <span>{role}{!tutor && !deskOnly && ` · ${PLAN_NAMES[hub.workspace.plan]}`}</span>
          </div>
          <Submit className="btn">Log out</Submit>
        </form>
      </aside>
      <main className="main" id="main" tabIndex={-1}>{children}</main>
    </div>
  );
}
