import { redirect } from "next/navigation";
import { lookVars, readLook } from "@/lib/calendar-look";
import { myBusinesses } from "@/lib/hub";
import { logoUrl } from "@/lib/logo";
import { logout, openBusiness } from "../../actions";
import { Logo } from "../../Logo";
import { Submit } from "../../Busy";

export const dynamic = "force-dynamic";
export const metadata = { title: "Choose a business" };

const ROLES = { owner: "Owner", admin: "Admin", front_desk: "Front desk", provider: "Staff" };
const initials = (name: string) => name.trim().split(/\s+/).map((x) => Array.from(x)[0]).slice(0, 2).join("").toUpperCase();

// One login, several businesses: pick which one to open. Shown after every login, and from "Switch business" in the menu.
// Under /dashboard because every other address could be a business's own booking link.
export default async function Choose() {
  const { email, list } = await myBusinesses();
  if (list.length < 2) redirect("/dashboard");
  return (
    <main className="auth">
      <div className="pickbiz">
        <Logo />
        <h1>Which business?</h1>
        <p>You&apos;re logged in as {email}.</p>
        <ul>
          {list.map(({ role, workspace: w }) => {
            const look = readLook(w.look), logo = logoUrl(w.id, w.branding);
            return (
              <li key={w.id}>
                <form action={openBusiness}>
                  <input type="hidden" name="id" value={w.id} />
                  <Submit className={look.theme === "plain" ? "plain" : ""} style={lookVars(look)}>
                    <span className="mark" aria-hidden>{logo ? <img src={logo} alt="" /> : initials(w.name)}</span>
                    <b>{w.name}</b>
                    <small>{ROLES[role]}</small>
                  </Submit>
                </form>
              </li>
            );
          })}
        </ul>
        <form action={logout}><Submit className="btn">Log in with another email</Submit></form>
      </div>
    </main>
  );
}
