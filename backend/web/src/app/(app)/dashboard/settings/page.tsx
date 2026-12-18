import { redirect } from "next/navigation";
import { getHub, vocab } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { addProvider, addService, connectBot, disconnectBot, editService, renameProvider, saveHours, saveLinks, setProviderActive, setServiceActive } from "../settings-actions";
import { Shell } from "../Shell";

export const dynamic = "force-dynamic";

// Monday first, using the database's weekday numbers (0 = Sunday).
const WEEK: [number, string][] = [[1, "Monday"], [2, "Tuesday"], [3, "Wednesday"], [4, "Thursday"], [5, "Friday"], [6, "Saturday"], [0, "Sunday"]];
const FLASH: Record<string, [string, boolean]> = {
  saved: ["Saved.", true], service_added: ["Service added.", true], provider_added: ["Added.", true],
  name: ["Give it a name (up to 80 characters).", false], duration: ["Length must be between 5 and 480 minutes.", false],
  capacity: ["How many people at once must be between 1 and 100.", false], hours: ["Each day needs a start and an end, and the end must be after the start. Leave both blank for a day off.", false],
  overlap: ["Two time blocks on the same day overlap. Nothing was changed.", false],
  price: ["Price must be a number like 45 or 45.50.", false],
  bot_on: ["Bot saved. Kopi Labs will finish switching it on.", true], bot_off: ["Bot disconnected.", true],
  bot_format: ["That doesn't look like a bot token. Copy the whole line BotFather gave you.", false],
  bot_unknown: ["Telegram doesn't recognise that token. Copy it again from BotFather.", false],
  bot_offline: ["We couldn't reach Telegram to check the token. Try again in a minute.", false],
  bot_taken: ["That bot is already connected to another business.", false],
  bot_other: ["A different bot is already connected. Disconnect it first.", false],
  bot_owner: ["Only the owner can connect or disconnect the bot.", false],
  denied: ["Only the owner or an admin can change settings.", false], failed: ["That didn't save. Refresh and try again.", false],
};
const hhmm = (t: string) => t.slice(0, 5);
const dollars = (c: number) => (c % 100 ? (c / 100).toFixed(2) : String(c / 100));

export default async function Settings({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  const hub = await getHub();
  if (!hub.workspace) redirect("/dashboard");
  if (hub.role !== "owner" && hub.role !== "admin") redirect("/dashboard");
  const w = hub.workspace;
  const v = vocab(w);
  const solo = w.type === "solo";
  const supabase = await supabaseServer();
  const [{ data: svcs }, { data: provs }, { data: links }, { data: rules, error: rulesError }, { data: bots, error: botsError }] = await Promise.all([
    supabase.from("services").select("id,name,duration_min,price_cents,capacity,is_trial,active").eq("workspace_id", w.id).order("name"),
    supabase.from("providers").select("id,name,active").eq("workspace_id", w.id).order("name"),
    supabase.from("provider_services").select("provider_id,service_id"),
    supabase.from("availability_rules").select("provider_id,weekday,start_time,end_time").eq("workspace_id", w.id).order("start_time"),
    supabase.from("channels").select("id,external_id,status").eq("workspace_id", w.id).eq("type", "telegram").order("created_at"),
  ]);
  const services = svcs ?? [], providers = provs ?? [];
  const linked = new Set((links ?? []).map((l) => `${l.provider_id}:${l.service_id}`));
  const activeServices = services.filter((s) => s.active), activeProviders = providers.filter((p) => p.active);
  const flash = m ? FLASH[m] : undefined;
  const noHours = activeProviders.filter((p) => !(rules ?? []).some((r) => r.provider_id === p.id));
  const unlinked = activeProviders.filter((p) => !(links ?? []).some((l) => l.provider_id === p.id));

  return (
    <Shell hub={hub} v={v} active="settings">
      <div className="top"><h1>Settings</h1><span className="date">{w.name}</span></div>
      <div className="content">
        {flash && <div className={flash[1] ? "ok-bar" : "alert-bar"} role="status">{flash[0]}</div>}
        {(noHours.length > 0 || unlinked.length > 0 || activeServices.length === 0) && (
          <div className="alert-bar" role="status">
            <b>Before anyone can book:</b>&nbsp;
            {activeServices.length === 0 ? "add a service. " : ""}
            {unlinked.length > 0 ? `Say what ${unlinked.map((p) => p.name).join(", ")} can do. ` : ""}
            {noHours.length > 0 ? `Set working hours for ${noHours.map((p) => p.name).join(", ")}.` : ""}
          </div>
        )}

        <section className="panel">
          <header><span>Services</span><span className="note">{activeServices.length} active</span></header>
          <div className="rows">
            {services.map((s) => (
              <div className="row set" key={s.id}>
                <div>
                  <b className={s.active ? "" : "hid"}>{s.name}</b> {s.is_trial && <span className="tag red">Trial</span>} {!s.active && <span className="tag">Hidden</span>}
                  <p>{s.duration_min} min{s.price_cents ? ` · $${dollars(s.price_cents)}` : ""}{s.capacity > 1 ? ` · up to ${s.capacity} at once` : ""}</p>
                </div>
                <form action={setServiceActive}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="active" value={s.active ? "0" : "1"} />
                  <button className="btn sm" type="submit">{s.active ? "Hide" : "Show again"}</button></form>
                <details className="edit">
                  <summary>Edit</summary>
                  <form action={editService} className="addrow"><input type="hidden" name="id" value={s.id} />
                    <label className="fl">Name<input className="input" name="name" maxLength={80} required defaultValue={s.name} /></label>
                    <label className="fl">Minutes<input className="input" name="duration" type="number" min={5} max={480} required defaultValue={s.duration_min} /></label>
                    <label className="fl">Price ($)<input className="input" name="price" inputMode="decimal" maxLength={8} defaultValue={s.price_cents ? dollars(s.price_cents) : ""} placeholder="Blank = not shown" /></label>
                    <label className="chk"><input type="checkbox" name="trial" defaultChecked={s.is_trial} /> First-time offer</label>
                    <button className="btn primary" type="submit">Save</button>
                  </form>
                  <p className="note pad">{v.sessions} already booked keep their old length.</p>
                </details>
              </div>
            ))}
          </div>
          <form action={addService} className="addrow">
            <label className="fl">Name<input className="input" name="name" maxLength={80} required placeholder="e.g. Haircut, Consultation, 60-minute session" /></label>
            <label className="fl">Minutes<input className="input" name="duration" type="number" min={5} max={480} step={5} defaultValue={60} required /></label>
            <label className="fl">Price ($)<input className="input" name="price" inputMode="decimal" maxLength={8} placeholder="Optional" /></label>
            <label className="fl">At once<input className="input" name="capacity" type="number" min={1} max={100} defaultValue={1} required /></label>
            <label className="chk"><input type="checkbox" name="trial" /> First-time offer</label>
            <button className="btn primary" type="submit">Add service</button>
          </form>
        </section>

        <section className="panel">
          <header><span>{solo ? "You" : v.providers}</span><span className="note">{activeProviders.length} active</span></header>
          <div className="rows">
            {providers.map((p) => (
              <div className="row set" key={p.id}>
                <div><b className={p.active ? "" : "hid"}>{p.name}</b> {!p.active && <span className="tag">Hidden</span>}</div>
                {!solo && (
                  <form action={setProviderActive}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="active" value={p.active ? "0" : "1"} />
                    <button className="btn sm" type="submit">{p.active ? "Hide" : "Show again"}</button></form>
                )}
                <details className="edit">
                  <summary>Rename</summary>
                  <form action={renameProvider} className="addrow"><input type="hidden" name="id" value={p.id} />
                    <label className="fl">Name<input className="input" name="name" maxLength={80} required defaultValue={p.name} /></label>
                    <button className="btn primary" type="submit">Save</button>
                  </form>
                </details>
              </div>
            ))}
          </div>
          {!solo && (
            <form action={addProvider} className="addrow">
              <label className="fl">Name<input className="input" name="name" maxLength={80} required placeholder={`${v.provider}'s name`} /></label>
              <button className="btn primary" type="submit">Add {v.provider.toLowerCase()}</button>
            </form>
          )}
          {!solo && <p className="note pad">Letting them log in comes later (invites). For now they appear on the calendar and can be booked.</p>}
        </section>

        {activeProviders.length > 0 && activeServices.length > 0 && (
          <section className="panel">
            <header><span>Who does what</span></header>
            <form action={saveLinks}>
              <div className="matrix" style={{ ["--n" as string]: activeProviders.length }}>
                <span />
                {activeProviders.map((p) => <b key={p.id}>{p.name}</b>)}
                {activeServices.map((s) => (
                  <div className="mrow" key={s.id}>
                    <span>{s.name}</span>
                    {activeProviders.map((p) => (
                      <label key={p.id} className="cell"><input type="checkbox" name="link" value={`${p.id}:${s.id}`} defaultChecked={linked.has(`${p.id}:${s.id}`)} aria-label={`${p.name} does ${s.name}`} /></label>
                    ))}
                  </div>
                ))}
              </div>
              <div className="addrow"><button className="btn primary" type="submit">Save</button></div>
            </form>
          </section>
        )}

        {rulesError && activeProviders.length > 0 && <div className="alert-bar" role="status">Working hours didn&apos;t load. Refresh the page before changing them.</div>}
        {!rulesError && activeProviders.map((p) => {
          const mine = (rules ?? []).filter((r) => r.provider_id === p.id);
          return (
            <section className="panel" key={p.id}>
              <header><span>Working hours{activeProviders.length > 1 || !solo ? `: ${p.name}` : ""}</span></header>
              <form action={saveHours}>
                <input type="hidden" name="provider" value={p.id} />
                <div className="hours">
                  {WEEK.map(([d, label]) => {
                    const day = mine.filter((x) => x.weekday === d);
                    return (
                      <div className="hday" key={d}>
                        <span>{label}</span>
                        <div className="hblocks">
                          {Array.from({ length: Math.max(2, day.length) }, (_, i) => (
                            <div className="hrow" key={i}>
                              <input className="input" type="time" name={`start_${d}`} defaultValue={day[i] ? hhmm(day[i].start_time) : ""} aria-label={`${label} start${i ? `, block ${i + 1}` : ""}`} />
                              <span className="note">to</span>
                              <input className="input" type="time" name={`end_${d}`} defaultValue={day[i] ? hhmm(day[i].end_time) : ""} aria-label={`${label} end${i ? `, block ${i + 1}` : ""}`} />
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className="note pad">Leave a day blank for a day off. Use the second block for a break, like 10am to 1pm, then 3pm to 7pm. {v.clients} can only book inside these hours.</p>
                <div className="addrow"><button className="btn primary" type="submit">Save hours</button></div>
              </form>
            </section>
          );
        })}

        <section className="panel">
          <header><span>Telegram bot</span><span className="note">{botsError ? "" : bots?.length ? "Connected" : "Not connected"}</span></header>
          {botsError ? (
            <p className="note pad top">This didn&apos;t load. Refresh the page.</p>
          ) : bots?.length ? (
            <div className="rows">
              {bots.map((b) => (
                <div className="row set" key={b.id}>
                  <div><b>Bot {b.external_id}</b> <span className={`tag ${b.status === "active" ? "teal" : ""}`}>{b.status === "active" ? "Connected" : "Switched off"}</span>
                    <p>{v.clients} book and get reminders through this bot.</p></div>
                  <span />
                  {hub.role === "owner" && (
                    <details className="edit">
                      <summary className="danger">Disconnect</summary>
                      <form action={disconnectBot} className="addrow"><input type="hidden" name="id" value={b.id} />
                        <p className="note">Everyone linked to this bot stops getting messages, and has to open the new bot&apos;s link to come back. {v.sessions} stay as they are.</p>
                        <button className="btn danger" type="submit">Yes, disconnect it</button>
                      </form>
                    </details>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="note pad top">Open <b>@BotFather</b> in Telegram, send <b>/newbot</b> and follow the steps. It gives you a token: paste it here. Treat it like a password and don&apos;t send it to anyone.</p>
          )}
          {hub.role !== "owner" ? (
            <p className="note pad top">Only the owner can connect or disconnect the bot.</p>
          ) : !botsError && (
            <form action={connectBot} className="addrow">
              <label className="fl">{bots?.length ? "New token for the same bot" : "Bot token"}<input className="input" name="token" type="password" autoComplete="off" spellCheck={false} maxLength={100} required placeholder="123456789:AA..." /></label>
              <button className="btn primary" type="submit">{bots?.length ? "Update token" : "Connect bot"}</button>
            </form>
          )}
        </section>
      </div>
    </Shell>
  );
}
