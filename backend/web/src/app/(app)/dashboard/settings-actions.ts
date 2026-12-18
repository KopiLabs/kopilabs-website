"use server";
// Settings: services, providers, who does what, weekly hours, the business's own Telegram bot. These save as the signed-in owner/admin, so row level security
// decides who may write (staff only; a provider may only change their own hours). Messages come from fixed codes.
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { getHub } from "@/lib/hub";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
// "45" or "45.50" in dollars; blank = no price shown. Returns cents, or null if it isn't a price.
const cents = (v: string) => (v === "" ? 0 : /^\d{1,5}(\.\d{1,2})?$/.test(v) ? Math.round(Number(v) * 100) : null);
const BOT_TOKEN = /^(\d{5,15}):[A-Za-z0-9_-]{30,60}$/;
const done = (code: string): never => redirect(`/dashboard/settings?m=${code}`);

async function staff() {
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) return done("denied");
  return { w: hub.workspace, supabase: await supabaseServer() };
}

export async function addService(f: FormData) {
  const { w, supabase } = await staff();
  const name = str(f, "name"), duration = Number(str(f, "duration")), capacity = Number(str(f, "capacity") || 1), price_cents = cents(str(f, "price"));
  if (name.length < 1 || name.length > 80) done("name");
  if (!Number.isInteger(duration) || duration < 5 || duration > 480) done("duration");
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100) done("capacity");
  if (price_cents === null) done("price");
  const { error } = await supabase.from("services").insert({ workspace_id: w.id, name, duration_min: duration, capacity, price_cents, is_trial: f.get("trial") === "on" });
  done(error ? "failed" : "service_added");
}

// Name, length, price and trial. Not "at once": bookings already made keep the rule they were booked under, so changing it would mix the two.
export async function editService(f: FormData) {
  const { w, supabase } = await staff();
  const id = str(f, "id"), name = str(f, "name"), duration = Number(str(f, "duration")), price_cents = cents(str(f, "price"));
  if (!UUID.test(id)) done("failed");
  if (name.length < 1 || name.length > 80) done("name");
  if (!Number.isInteger(duration) || duration < 5 || duration > 480) done("duration");
  if (price_cents === null) done("price");
  const { data, error } = await supabase.from("services").update({ name, duration_min: duration, price_cents, is_trial: f.get("trial") === "on" })
    .eq("id", id).eq("workspace_id", w.id).select("id");
  done(error || !data?.length ? "failed" : "saved");
}

export async function setServiceActive(f: FormData) {
  const { w, supabase } = await staff();
  const id = str(f, "id");
  if (!UUID.test(id)) done("failed");
  const { error } = await supabase.from("services").update({ active: str(f, "active") === "1" }).eq("id", id).eq("workspace_id", w.id);
  done(error ? "failed" : "saved");
}

export async function addProvider(f: FormData) {
  const { w, supabase } = await staff();
  const name = str(f, "name");
  if (name.length < 1 || name.length > 80) done("name");
  const { error } = await supabase.from("providers").insert({ workspace_id: w.id, name });
  done(error ? "failed" : "provider_added");
}

export async function renameProvider(f: FormData) {
  const { w, supabase } = await staff();
  const id = str(f, "id"), name = str(f, "name");
  if (!UUID.test(id)) done("failed");
  if (name.length < 1 || name.length > 80) done("name");
  const { data, error } = await supabase.from("providers").update({ name }).eq("id", id).eq("workspace_id", w.id).select("id");
  done(error || !data?.length ? "failed" : "saved");
}

export async function setProviderActive(f: FormData) {
  const { w, supabase } = await staff();
  const id = str(f, "id");
  if (!UUID.test(id)) done("failed");
  const { error } = await supabase.from("providers").update({ active: str(f, "active") === "1" }).eq("id", id).eq("workspace_id", w.id);
  done(error ? "failed" : "saved");
}

// "Who does what": the form lists every provider x service pair as a checkbox; we only add the new ticks and remove the cleared ones.
export async function saveLinks(f: FormData) {
  const { w, supabase } = await staff();
  const [{ data: provs }, { data: svcs }, { data: have }] = await Promise.all([
    supabase.from("providers").select("id").eq("workspace_id", w.id),
    supabase.from("services").select("id").eq("workspace_id", w.id),
    supabase.from("provider_services").select("provider_id,service_id"),
  ]);
  const okP = new Set((provs ?? []).map((p) => p.id)), okS = new Set((svcs ?? []).map((s) => s.id));
  const want = new Set(f.getAll("link").map(String).filter((v) => { const [p, s] = v.split(":"); return okP.has(p) && okS.has(s); }));
  const cur = new Set((have ?? []).filter((r) => okP.has(r.provider_id) && okS.has(r.service_id)).map((r) => `${r.provider_id}:${r.service_id}`));
  const add = [...want].filter((x) => !cur.has(x)).map((x) => { const [provider_id, service_id] = x.split(":"); return { provider_id, service_id }; });
  const del = [...cur].filter((x) => !want.has(x));
  if (add.length) { const { error } = await supabase.from("provider_services").insert(add); if (error) done("failed"); }
  for (const x of del) {
    const [p, s] = x.split(":");
    const { error } = await supabase.from("provider_services").delete().eq("provider_id", p).eq("service_id", s);
    if (error) done("failed");
  }
  done("saved");
}

// Weekly hours for one provider: one or more windows per day (all blank = not working). 0 = Sunday, as the database counts.
export async function saveHours(f: FormData) {
  const { w, supabase } = await staff();
  const provider = str(f, "provider");
  if (!UUID.test(provider)) done("failed");
  const rows: { workspace_id: string; provider_id: string; weekday: number; start_time: string; end_time: string }[] = [];
  for (let d = 0; d <= 6; d++) {
    const starts = f.getAll(`start_${d}`).map((v) => String(v).trim()), ends = f.getAll(`end_${d}`).map((v) => String(v).trim());
    const windows = starts.map((a, i) => [a, ends[i] ?? ""]).filter(([a, b]) => a || b);
    if (windows.some(([a, b]) => !TIME.test(a) || !TIME.test(b) || b <= a)) done("hours");
    windows.sort((x, y) => x[0].localeCompare(y[0]));
    if (windows.some(([a], i) => i > 0 && a < windows[i - 1][1])) done("overlap");
    for (const [a, b] of windows) rows.push({ workspace_id: w.id, provider_id: provider, weekday: d, start_time: a, end_time: b });
  }
  const { data: old, error: e0 } = await supabase.from("availability_rules").select("workspace_id,provider_id,weekday,start_time,end_time").eq("provider_id", provider).eq("workspace_id", w.id);
  if (e0) done("failed");
  const { error: e1 } = await supabase.from("availability_rules").delete().eq("provider_id", provider).eq("workspace_id", w.id);
  if (e1) done("failed");
  if (rows.length) {
    const { error: e2 } = await supabase.from("availability_rules").insert(rows);
    if (e2) { if (old?.length) await supabase.from("availability_rules").insert(old); done("failed"); } // put the old hours back
  }
  done("saved");
}

// The business's own Telegram bot. The token is checked with Telegram, then goes straight to the database's vault (set_channel):
// it is never logged, put in a web address or shown again. Only the owner may do this; the database checks that too.
export async function connectBot(f: FormData) {
  const { w, supabase } = await staff();
  const token = str(f, "token"), botId = BOT_TOKEN.exec(token)?.[1];
  if (!botId) return done("bot_format");
  const { data: current, error: e0 } = await supabase.from("channels").select("external_id").eq("workspace_id", w.id).eq("type", "telegram");
  if (e0) done("failed");
  if (current?.some((c) => c.external_id !== botId)) done("bot_other"); // one bot per business: disconnect the old one first
  let known: boolean;
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/getMe`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (r.status >= 500 || r.status === 429) throw new Error("Telegram is busy");
    known = r.ok;
  } catch {
    return done("bot_offline");
  }
  if (!known) done("bot_unknown");
  const { error } = await supabase.rpc("set_channel", { p_workspace: w.id, p_type: "telegram", p_external_id: botId, p_token: token });
  done(!error ? "bot_on" : /already connected/.test(error.message) ? "bot_taken" : /Only the owner/.test(error.message) ? "bot_owner" : "failed");
}

export async function disconnectBot(f: FormData) {
  const { w, supabase } = await staff();
  const id = str(f, "id");
  if (!UUID.test(id)) done("failed");
  const { data } = await supabase.from("channels").select("id").eq("id", id).eq("workspace_id", w.id).maybeSingle();
  if (!data) done("failed");
  const { error } = await supabase.rpc("remove_channel", { p_channel: id });
  done(!error ? "bot_off" : /Only the owner/.test(error.message) ? "bot_owner" : "failed");
}
