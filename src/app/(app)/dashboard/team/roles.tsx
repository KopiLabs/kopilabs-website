// What each role can do, shown as one card per role. Read only: the roles are fixed, so nobody can build a role that breaks the rules.
// A cell is "Yes"/"All" (full), "No", or words that say how far it goes (partial).
const CHART: [string, string, string, string, string][] = [
  // what, owner, admin, front desk, staff
  ["See customers", "All", "All", "All", "Their own"],
  ["Edit customers and add notes", "Yes", "Yes", "Yes", "Their own"],
  ["Make, move and cancel bookings", "Yes", "Yes", "Yes", "Their own"],
  ["Customer documents", "Yes", "Yes", "Yes", "No"],
  ["Delete customers", "Yes", "Yes", "No", "No"],
  ["Settings, services and prices", "Yes", "Yes", "No", "No"],
  ["Invite and remove people", "Yes", "Staff and front desk", "No", "No"],
  ["Admins and billing", "Yes", "No", "No", "No"],
];

const ROLES = [
  { id: "owner", name: "Owner", tone: "espresso", line: "Runs the business. Can do everything.",
    art: <><path d="M12 30l-2-16 8 6 6-10 6 10 8-6-2 16z" /><path d="M13 35h22" /></> },
  { id: "admin", name: "Admin", tone: "teal", line: "Manages the day to day and the team.",
    art: <><path d="M24 8l13 5v10c0 9-6 15-13 17-7-2-13-8-13-17V13z" /><path d="M18 24l4 4 8-8" /></> },
  { id: "front_desk", name: "Front desk", tone: "amber", line: "Looks after customers and bookings.",
    art: <><path d="M10 32h28M13 32a11 11 0 0122 0M24 21v-5M20 16h8" /><path d="M8 38h32" /></> },
  { id: "provider", name: "Staff", tone: "stone", line: "Sees only their own customers and bookings.",
    art: <><circle cx="24" cy="17" r="7" /><path d="M11 39c1-8 6-12 13-12s12 4 13 12" /></> },
];

const level = (c: string) => (c === "No" ? "no" : c === "Yes" || c === "All" ? "yes" : "part");

export function RoleCards({ you }: { you: string }) {
  return (
    <section className="roles" aria-labelledby="roles-h">
      <div><h2 id="roles-h">What each role can do</h2><p className="note">Roles are fixed, so pick the one that fits the job.</p></div>
      <div className="rolegrid">
        {ROLES.map((role, i) => {
          const rows = CHART.map((r) => [r[0], r[i + 1]] as const);
          const can = rows.filter(([, c]) => c !== "No").length;
          return (
            <article className={`roleview ${role.tone}`} key={role.id}>
              <div className="roleart">
                <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">{role.art}</svg>
                {role.id === you && <span className="youtag">Your role</span>}
              </div>
              <div className="rolebody">
                <h3>{role.name}</h3>
                <p>{role.line}</p>
                <div className="meter" aria-hidden="true">{CHART.map((r, n) => <i key={r[0]} className={n < can ? "on" : ""} />)}</div>
                <p className="note">{can} of {CHART.length} things</p>
                <ul>
                  {rows.map(([what, c]) => (
                    <li key={what} className={level(c)}>
                      <span className="mark" aria-hidden="true" />
                      <span>{what}{level(c) === "part" && <em>{c} only</em>}{level(c) === "no" && <span className="sr"> (no)</span>}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
