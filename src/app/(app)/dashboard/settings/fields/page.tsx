import { redirect } from "next/navigation";
import { getHub, vocab } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { Shell } from "../../Shell";
import { editField, moveField, setFieldHidden } from "../../field-actions";
import { AddBox } from "./ui";
import { Head } from "../head";

export const dynamic = "force-dynamic";

const FLASH: Record<string, [string, boolean]> = {
  added: ["Field added. It now appears on every customer's page.", true], saved: ["Saved.", true], restored: ["Field restored, with its answers.", true],
  removed: ["Field removed. Its answers are kept, so it can be restored.", true],
  name: ["Enter a field name.", false], choices: ["Add at least two choices.", false], dup: ["A field with that name already exists. Check the removed fields too.", false],
  many: ["The limit is 30 fields. Remove one first.", false], failed: ["Something went wrong. Please try again.", false],
};
const KIND: Record<string, string> = { text: "Words", number: "A number", date: "A date", select: "Pick from a list", checkbox: "Yes or no" };
type Field = { id: string; label: string; type: string; options: string[]; hidden: boolean; staff_can_see: boolean };

export default async function FieldsPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) redirect("/dashboard");
  const w = hub.workspace, v = vocab(w);
  const { data } = await (await supabaseServer()).from("custom_fields").select("id,label,type,options,hidden,staff_can_see").eq("workspace_id", w.id).eq("entity", "contact").order("sort").order("label");
  const all = (data ?? []) as Field[];
  const shown = all.filter((f) => !f.hidden), gone = all.filter((f) => f.hidden);
  const flash = m ? FLASH[m] : undefined;

  return (
    <Shell hub={hub} v={v} active="settings">
      <div className="top"><a className="crumb" href="/dashboard/settings">Settings</a><span className="crumb-sep" aria-hidden>›</span><h1>Customer fields</h1></div>
      <div className="content">
        {flash && <div className={flash[1] ? "ok-bar" : "alert-bar"} role="status">{flash[0]}</div>}
        <Head sign="fields" title="Customer fields" line="Extra things you want to remember about each customer." />
        <div className="grid">
          <div className="cust-col">
            <section className="panel">
              <header><span>Your fields</span><span className="note">{shown.length} of 30</span></header>
              {shown.length === 0 && <div className="empty"><h3>No custom fields yet</h3><p>Add one, like “School” or “Birthday”, and it appears on every customer&apos;s page.</p></div>}
              <div className="rows">
                {shown.map((f, i) => (
                  <div className="fieldrow" key={f.id}>
                    <div className="arrows">
                      {(["up", "down"] as const).map((dir) => (
                        <form action={moveField} key={dir}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="dir" value={dir} />
                          <button className="btn sm" type="submit" aria-label={`Move ${f.label} ${dir}`} disabled={dir === "up" ? i === 0 : i === shown.length - 1}>{dir === "up" ? "↑" : "↓"}</button>
                        </form>
                      ))}
                    </div>
                    <div className="who">
                      <b>{f.label}</b>
                      <p className="note">{KIND[f.type]}{f.type === "select" ? `: ${f.options.join(", ")}` : ""}{f.staff_can_see ? "" : " · hidden from staff"}</p>
                      <details>
                        <summary className="note">Change</summary>
                        <form action={editField} className="stack">
                          <input type="hidden" name="id" value={f.id} />
                          <label className="note">Name<input className="input" name="label" defaultValue={f.label} maxLength={40} required /></label>
                          {f.type === "select" && <label className="note">Choices, one per line<textarea className="input" name="options" rows={4} defaultValue={f.options.join("\n")} /></label>}
                          <label className="note">Who sees it
                            <select className="input" name="who" defaultValue={f.staff_can_see ? "everyone" : "not_staff"}><option value="everyone">Everyone on the team</option><option value="not_staff">Owner, admin and front desk only</option></select>
                          </label>
                          <div><button className="btn sm primary" type="submit">Save</button></div>
                        </form>
                      </details>
                    </div>
                    <form action={setFieldHidden}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="hidden" value="1" /><button className="btn sm danger" type="submit">Remove</button></form>
                  </div>
                ))}
              </div>
            </section>
            {gone.length > 0 && (
              <section className="panel">
                <header><span>Removed</span><span className="note">Answers are kept</span></header>
                <div className="rows">
                  {gone.map((f) => (
                    <div className="fieldrow gone" key={f.id}>
                      <span />
                      <div className="who"><b>{f.label}</b><p className="note">{KIND[f.type]}</p></div>
                      <form action={setFieldHidden}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="hidden" value="0" /><button className="btn sm" type="submit">Bring back</button></form>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
          <div className="cust-col">
            <section className="panel">
              <header><span>Add a field</span></header>
              <AddBox key={all.length} template={w.template ?? "other"} used={all.map((f) => f.label.toLowerCase())} />
            </section>
          </div>
        </div>
      </div>
    </Shell>
  );
}
