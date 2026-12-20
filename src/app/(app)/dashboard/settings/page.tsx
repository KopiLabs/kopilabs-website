import { redirect } from "next/navigation";
import { clock } from "@/lib/clock";
import { getHub, vocab } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { connectBot, disconnectBot, saveProvider, saveService, setProviderActive, setServiceActive } from "../settings-actions";
import { Flash } from "../Flash";
import { Shell } from "../Shell";
import { HoursForm } from "./HoursForm";
import { Theme } from "./Theme";
import { Business, Faqs, Privacy, Rules, type Biz, type Faq } from "./more";

export const dynamic = "force-dynamic";

// One section on screen at a time (?s=), and one form open at a time (?edit=<id> or new). The side menu doubles as the setup
// checklist: the progress bar shows until all five are done, then this is a plain settings page.

// Monday first, using the database's weekday numbers (0 = Sunday).
const WEEK: [number, string][] = [[1, "Monday"], [2, "Tuesday"], [3, "Wednesday"], [4, "Thursday"], [5, "Friday"], [6, "Saturday"], [0, "Sunday"]];
const FLASH: Record<string, [string, boolean]> = {
  saved: ["Saved.", true], service_added: ["Service added.", true], provider_added: ["Added. Next, set their working hours.", true],
  name: ["Give it a name (up to 80 characters).", false], bizname: ["Give your business a name (2 to 80 characters).", false],
  toolong: ["That's too long.", false], bizphone: ["That phone number looks wrong.", false], number: ["Pick a value from the list.", false],
  slug: ["That link can't be used. Use 3 to 40 small letters, numbers or dashes.", false], slug_taken: ["Another business already uses that link.", false],
  email: ["That email looks wrong.", false], faq_len: ["A question (up to 120 letters) and an answer (up to 1000) are both needed.", false],
  duration: ["Length must be between 5 and 480 minutes.", false], capacity: ["How many people at once must be between 1 and 100.", false],
  hours: ["Each time block needs a start and an end, and the end must be after the start. Nothing was changed.", false],
  overlap: ["Two time blocks on the same day overlap. Nothing was changed.", false],
  price: ["Price must be a number like 45 or 45.50.", false],
  links: ["The name was saved, but not which services they do. Check the ticks and save again.", false],
  bot_on: ["Bot saved. Kopi Labs will finish switching it on.", true], bot_off: ["Bot disconnected.", true],
  bot_format: ["That doesn't look like a bot token. Copy the whole line BotFather gave you.", false],
  bot_unknown: ["Telegram doesn't recognise that token. Copy it again from BotFather.", false],
  bot_offline: ["We couldn't reach Telegram to check the token. Try again in a minute.", false],
  bot_taken: ["That bot is already connected to another business.", false],
  bot_other: ["A different bot is already connected. Disconnect it first.", false],
  owner: ["Only the owner can change this.", false],
  denied: ["Only the owner or an admin can change settings.", false], failed: ["That didn't save. Refresh and try again.", false],
};
type Rule = { provider_id: string; weekday: number; start_time: string; end_time: string };
const hhmm = (t: string) => t.slice(0, 5);
const dollars = (c: number) => (c % 100 ? (c / 100).toFixed(2) : String(c / 100));
// ["Mon to Fri: 10:00 am to 1:00 pm, 3:00 pm to 7:00 pm", "Sat: 9:00 am to 1:00 pm"]: neighbouring days with the same hours share a line.
function hoursSummary(rules: Rule[]) {
  const out: { from: string; to: string; text: string; last: number }[] = [];
  WEEK.forEach(([d, label], i) => {
    const text = rules.filter((r) => r.weekday === d).map((r) => `${clock(r.start_time)} to ${clock(r.end_time)}`).join(", ");
    if (!text) return;
    const prev = out[out.length - 1], day = label.slice(0, 3);
    if (prev && prev.last === i - 1 && prev.text === text) { prev.to = day; prev.last = i; } else out.push({ from: day, to: day, text, last: i });
  });
  return out.map((g) => `${g.from === g.to ? g.from : `${g.from} to ${g.to}`}: ${g.text}`);
}

export default async function Settings({ searchParams }: { searchParams: Promise<{ m?: string; s?: string; edit?: string }> }) {
  const { m, s: wanted, edit } = await searchParams;
  const hub = await getHub();
  if (!hub.workspace) redirect("/dashboard");
  if (hub.role !== "owner" && hub.role !== "admin") redirect("/dashboard");
  const w = hub.workspace, v = vocab(w);
  const solo = w.type === "solo", owner = hub.role === "owner";
  const one = v.provider.toLowerCase();
  const supabase = await supabaseServer();
  const [bizR, faqR, svcR, provR, linkR, ruleR, botR] = await Promise.all([
    supabase.from("workspaces").select("name,address,phone,hours,slug,labels,settings,pdpa_contact_name,pdpa_contact_email").eq("id", w.id).single(),
    supabase.from("faq").select("id,title,keywords,answer").eq("workspace_id", w.id).order("sort").order("title"),
    supabase.from("services").select("id,name,duration_min,price_cents,capacity,is_trial,active,description").eq("workspace_id", w.id).order("name"),
    supabase.from("providers").select("id,name,active,user_id,subjects,levels,bot_line,show_in_bot").eq("workspace_id", w.id).order("name"),
    supabase.from("provider_services").select("provider_id,service_id"),
    supabase.from("availability_rules").select("provider_id,weekday,start_time,end_time").eq("workspace_id", w.id).order("start_time"),
    supabase.from("channels").select("id,external_id,status").eq("workspace_id", w.id).eq("type", "telegram").order("created_at"),
  ]);
  // Never show half the data: an empty hours form that only failed to load could be saved over the real hours.
  if (bizR.error || faqR.error || svcR.error || provR.error || linkR.error || ruleR.error || botR.error) {
    return (
      <Shell hub={hub} v={v} active="settings">
        <div className="top"><h1>Settings</h1></div>
        <div className="content"><div className="alert-bar" role="status">Settings didn&apos;t load. Refresh the page.</div></div>
      </Shell>
    );
  }
  const biz = bizR.data as unknown as Biz, faqs = faqR.data as Faq[];
  const services = svcR.data, providers = provR.data, links = linkR.data, rules: Rule[] = ruleR.data, bots = botR.data;
  const activeServices = services.filter((x) => x.active), activeProviders = providers.filter((x) => x.active);
  const does = (p: string) => activeServices.filter((x) => links.some((l) => l.provider_id === p && l.service_id === x.id));
  const hoursOf = (p: string) => rules.filter((r) => r.provider_id === p);

  // `done` marks the five steps a new business needs; the others are never "to do"
  const sections: { id: string; label: string; done?: boolean }[] = [
    { id: "business", label: "Business", done: w.name.trim().length > 1 },
    { id: "theme", label: "Theme" },
    { id: "rules", label: "Booking rules" },
    { id: "services", label: "Services", done: activeServices.length > 0 },
    { id: "team", label: solo ? "You" : "Team", done: activeProviders.length > 0 && activeProviders.every((p) => does(p.id).length > 0) },
    { id: "hours", label: "Working hours", done: activeProviders.length > 0 && activeProviders.every((p) => hoursOf(p.id).length > 0) },
    { id: "bot", label: "Bot and FAQ", done: bots.some((b) => b.status === "active") },
    { id: "privacy", label: "Privacy and data" },
  ];
  const steps = sections.filter((x) => x.done !== undefined);
  const finished = steps.filter((x) => x.done).length, ready = finished === steps.length;
  const at = Math.max(0, sections.findIndex((x) => x.id === (wanted ?? sections.find((y) => y.done === false)?.id)));
  const here = sections[at], next = sections.slice(at + 1).find((x) => x.done !== undefined);
  const href = (s: string, e?: string) => `/dashboard/settings?s=${s}${e ? `&edit=${e}` : ""}`;
  const flash = m ? FLASH[m] : undefined;

  const service = services.find((x) => x.id === edit), provider = providers.find((x) => x.id === edit), hoursFor = activeProviders.find((x) => x.id === edit);
  const editing = (here.id === "services" && (edit === "new" || !!service)) || (here.id === "team" && ((edit === "new" && !solo) || !!provider)) || (here.id === "hours" && !!hoursFor);

  return (
    <Shell hub={hub} v={v} active="settings">
      <div className="top"><h1>Settings</h1></div>
      <div className="content">
        <div className="setwrap">
          {!ready && (
            <div className="setprog">
              <div><b>Set up your business</b><span>{finished} of {steps.length} done</span></div>
              <div className="pbar" role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={finished}><i style={{ width: `${(finished / steps.length) * 100}%` }} /></div>
            </div>
          )}
          <nav className="setnav" aria-label="Settings sections">
            {sections.map((x) => (
              <a key={x.id} href={href(x.id)} className={x.id === here.id ? "on" : ""} aria-current={x.id === here.id ? "page" : undefined}>
                {x.label}
                {!ready && x.done !== undefined && (x.done ? <span className="sdone" role="img" aria-label="Done">✓</span> : <span className="todo">To do</span>)}
              </a>
            ))}
            <a href="/dashboard/settings/fields">Customer fields</a>
            <a href="/dashboard/settings/activity">Activity log</a>
          </nav>

          <section className="panel setbody">
            {flash && <Flash key={Date.now()} text={flash[0]} ok={flash[1]} />}

            {here.id === "business" && <Business key={JSON.stringify(biz)} biz={biz} owner={owner} clients={v.clients} />}
            {here.id === "theme" && <Theme raw={w.look} owner={owner} session={v.session} />}
            {here.id === "rules" && <Rules key={JSON.stringify(biz.settings)} biz={biz} owner={owner} sessions={v.sessions} />}
            {here.id === "privacy" && <Privacy biz={biz} owner={owner} clients={v.contacts} />}

            {here.id === "services" && !editing && (
              <>
                <div className="sethead"><h2>Services</h2><a className="btn primary" href={href("services", "new")}>Add service</a></div>
                <p className="lead">What people can book with you.</p>
                {services.length === 0 && <p className="none">No services yet. Add your first one.</p>}
                {[...activeServices, ...services.filter((x) => !x.active)].map((x) => (
                  <div className="sitem" key={x.id}>
                    <div>
                      <b className={x.active ? "" : "off"}>{x.name}</b> {x.is_trial && <span className="tag teal">First-time offer</span>} {!x.active && <span className="tag">Hidden</span>}
                      <p>{x.duration_min} min{x.price_cents ? `, $${dollars(x.price_cents)}` : ""}{x.capacity > 1 ? `, up to ${x.capacity} people at once` : ""}</p>
                      {x.active && activeProviders.length > 0 && !activeProviders.some((p) => does(p.id).some((d) => d.id === x.id)) && <p className="warn">Nobody does this yet, so it can&apos;t be booked. Choose who under {solo ? "You" : "Team"}.</p>}
                    </div>
                    {x.active ? <a className="btn" href={href("services", x.id)} aria-label={`Edit ${x.name}`}>Edit</a> : (
                      <form action={setServiceActive}><input type="hidden" name="id" value={x.id} /><input type="hidden" name="active" value="1" /><button className="btn" type="submit">Show again</button></form>
                    )}
                  </div>
                ))}
              </>
            )}
            {here.id === "services" && editing && (
              <>
                <h2>{service ? "Edit service" : "Add a service"}</h2>
                <form action={saveService} className="sform" key={edit}>
                  {service && <input type="hidden" name="id" value={service.id} />}
                  <label className="fl">Name<input className="input" name="name" maxLength={80} required defaultValue={service?.name} /></label>
                  <label className="fl">Short description (optional)<input className="input" name="description" maxLength={150} defaultValue={service?.description} placeholder="e.g. One-to-one, for pupils who need to catch up" /><span className="note">The bot shows this under the service, to help people choose.</span></label>
                  <div className="two">
                    <label className="fl">Length (minutes)<input className="input" name="duration" type="number" min={5} max={480} required defaultValue={service?.duration_min ?? 60} /></label>
                    <label className="fl">Price in $ (optional)<input className="input" name="price" inputMode="decimal" maxLength={8} pattern="\d{1,5}(\.\d{1,2})?" title="A number like 45 or 45.50" defaultValue={service?.price_cents ? dollars(service.price_cents) : ""} /></label>
                  </div>
                  {!service && <label className="fl">How many people at once<input className="input" name="capacity" type="number" min={1} max={100} required defaultValue={1} /><span className="note">1 for one-to-one, more for a group. This can&apos;t be changed later.</span></label>}
                  <label className="chk"><input type="checkbox" name="trial" defaultChecked={service?.is_trial} /> This is a first-time offer</label>
                  {service && <p className="note">{v.sessions} already booked keep their old length.</p>}
                  <div className="acts"><button className="btn primary" type="submit">Save</button><a className="btn" href={href("services")}>Cancel</a></div>
                </form>
                {service && (
                  <form action={setServiceActive} className="sfoot"><input type="hidden" name="id" value={service.id} /><input type="hidden" name="active" value="0" />
                    <p>Stop offering this? Hide it. {v.sessions} already booked stay.</p><button className="btn" type="submit">Hide service</button></form>
                )}
              </>
            )}

            {here.id === "team" && !editing && (
              <>
                <div className="sethead"><h2>{solo ? "You" : v.providers}</h2>{!solo && <a className="btn primary" href={href("team", "new")}>Add {one}</a>}</div>
                <p className="lead">{solo ? "Your name, and which services you do." : "Who people can book, and which services they do."}</p>
                {providers.length === 0 && <p className="none">Nobody here yet. Add your first {one}.</p>}
                {[...activeProviders, ...providers.filter((x) => !x.active)].map((p) => (
                  <div className="sitem" key={p.id}>
                    <div>
                      <b className={p.active ? "" : "off"}>{p.name}</b> {!p.active && <span className="tag">Hidden</span>}
                      {p.active && (does(p.id).length ? <p>{does(p.id).map((x) => x.name).join(", ")}</p> : <p className="warn">No services chosen, so can&apos;t be booked.</p>)}
                    </div>
                    {p.active ? <a className="btn" href={href("team", p.id)} aria-label={`Edit ${p.name}`}>Edit</a> : (
                      <form action={setProviderActive}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="active" value="1" /><button className="btn" type="submit">Show again</button></form>
                    )}
                  </div>
                ))}
                {!solo && (
                  <p className="lead" style={{ marginTop: 20 }}>Who can sign in, and what they can do, is on the <a href="/dashboard/team"><b>Team and access</b></a> page.</p>
                )}
              </>
            )}
            {here.id === "team" && editing && (
              <>
                <h2>{provider ? `Edit ${provider.name}` : `Add ${one}`}</h2>
                <form action={saveProvider} className="sform" key={edit}>
                  {provider && <input type="hidden" name="id" value={provider.id} />}
                  <label className="fl">Name<input className="input" name="name" maxLength={80} required defaultValue={provider?.name} /></label>
                  <div className="two">
                    <label className="fl">Subjects (optional)<input className="input" name="subjects" maxLength={300} defaultValue={(provider?.subjects ?? []).join(", ")} placeholder="Maths, Science" /></label>
                    <label className="fl">Levels (optional)<input className="input" name="levels" maxLength={300} defaultValue={(provider?.levels ?? []).join(", ")} placeholder="P5, P6, Sec 1" /></label>
                  </div>
                  <p className="note">Separate with commas. Write levels the same way as on your {v.clients.toLowerCase()}&apos; records. Leave empty if it doesn&apos;t apply.</p>
                  <label className="fl">One line about them (optional)<input className="input" name="bot_line" maxLength={100} defaultValue={provider?.bot_line} placeholder="e.g. 8 years of PSLE Maths" /></label>
                  <label className="chk"><input type="checkbox" name="show_in_bot" defaultChecked={provider?.show_in_bot} /> Show this line to people booking. Check they are happy with it first.</label>
                  <fieldset>
                    <legend>{solo ? "Which services do you do?" : "Which services do they do?"}</legend>
                    {activeServices.length === 0 && <p className="note">Add a service first, then come back to choose.</p>}
                    {activeServices.map((x) => (
                      <label className="chk" key={x.id}><input type="checkbox" name="service" value={x.id} defaultChecked={provider ? links.some((l) => l.provider_id === provider.id && l.service_id === x.id) : true} /> {x.name}</label>
                    ))}
                  </fieldset>
                  <div className="acts"><button className="btn primary" type="submit">Save</button><a className="btn" href={href("team")}>Cancel</a></div>
                </form>
                {provider && !solo && (
                  <form action={setProviderActive} className="sfoot"><input type="hidden" name="id" value={provider.id} /><input type="hidden" name="active" value="0" />
                    <p>Not working here any more? Hide them. {v.sessions} already booked stay.</p><button className="btn" type="submit">Hide {one}</button></form>
                )}
              </>
            )}

            {here.id === "hours" && !hoursFor && (
              <>
                <h2>Working hours</h2>
                <p className="lead">People can only book inside these hours.</p>
                {activeProviders.length === 0 && <p className="none">Add someone under {solo ? "You" : "Team"} first, then set their hours here.</p>}
                {activeProviders.map((p) => {
                  const lines = hoursSummary(hoursOf(p.id));
                  return (
                    <div className="sitem" key={p.id}>
                      <div><b>{p.name}</b>{lines.length ? lines.map((l) => <p key={l}>{l}</p>) : <p className="warn">No hours yet, so can&apos;t be booked.</p>}</div>
                      <a className={`btn${lines.length ? "" : " primary"}`} href={href("hours", p.id)} aria-label={`${lines.length ? "Edit" : "Set"} hours for ${p.name}`}>{lines.length ? "Edit" : "Set hours"}</a>
                    </div>
                  );
                })}
              </>
            )}
            {here.id === "hours" && hoursFor && (
              <>
                <h2>Hours for {hoursFor.name}</h2>
                <p className="lead">Tap the days they work, then set the time.</p>
                <HoursForm key={edit} provider={hoursFor.id} back={href("hours")} week={WEEK.map(([d, label]) => ({
                  d, label, blocks: hoursOf(hoursFor.id).filter((x) => x.weekday === d).map((x): [string, string] => [hhmm(x.start_time), hhmm(x.end_time)]),
                }))} />
              </>
            )}

            {here.id === "bot" && (
              <>
                <h2>Bot and FAQ</h2>
                <p className="lead">{v.clients} book and get reminders through your own bot.</p>
                {bots.map((b) => (
                  <div className="sitem" key={b.id}>
                    <div><b>Bot {b.external_id}</b> <span className={`tag ${b.status === "active" ? "teal" : ""}`}>{b.status === "active" ? "Connected" : "Switched off"}</span></div>
                  </div>
                ))}
                {!owner ? <p className="note">Only the owner can connect or disconnect the bot.</p> : bots.length === 0 ? (
                  <>
                    <ol className="steps">
                      <li>Open <b>@BotFather</b> in Telegram.</li>
                      <li>Send <b>/newbot</b> and follow its questions.</li>
                      <li>Copy the token it gives you and paste it below. Treat it like a password.</li>
                    </ol>
                    <form action={connectBot} className="sform">
                      <label className="fl">Bot token<input className="input" name="token" type="password" autoComplete="off" spellCheck={false} maxLength={100} required /></label>
                      <div className="acts"><button className="btn primary" type="submit">Connect bot</button></div>
                    </form>
                  </>
                ) : (
                  <>
                    <details className="sdet">
                      <summary>Update the token</summary>
                      <form action={connectBot} className="sform">
                        <label className="fl">New token for the same bot<input className="input" name="token" type="password" autoComplete="off" spellCheck={false} maxLength={100} required /></label>
                        <div className="acts"><button className="btn primary" type="submit">Update token</button></div>
                      </form>
                    </details>
                    {bots.map((b) => (
                      <details className="sdet" key={b.id}>
                        <summary>Disconnect{bots.length > 1 ? ` bot ${b.external_id}` : ""}</summary>
                        <form action={disconnectBot} className="sform"><input type="hidden" name="id" value={b.id} />
                          <p>Everyone linked to this bot stops getting messages, and has to open the new bot&apos;s link to come back. {v.sessions} stay as they are.</p>
                          <div className="acts"><button className="btn danger" type="submit">Yes, disconnect it</button></div>
                        </form>
                      </details>
                    ))}
                  </>
                )}
              </>
            )}

            {here.id === "bot" && <Faqs faqs={faqs} edit={edit} />}

            {!ready && !editing && here.done && next && <div className="snext"><a className="btn" href={href(next.id)}>Next: {next.label} →</a></div>}
          </section>
        </div>
      </div>
    </Shell>
  );
}
