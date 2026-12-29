"use server";
// Settings: business name, services, team, weekly hours, the business's own Telegram bot. These save as the signed-in owner/admin,
// so row level security decides who may write. Messages come from fixed codes. Every action returns to the section it came from.
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { getHub } from "@/lib/hub";
import { LOGOS, LOGO_MAX, logoType } from "@/lib/logo";
import { whatsappOk } from "@/lib/booking-link";
import { LINE_MAX, LINK_NAME_MAX, MAX_LINKS, SHOPFRONTS, cleanUrl, type PageLink } from "@/lib/shopfronts";
import type { Mistake } from "../Busy";
import { FLASH } from "./settings/says";

type Section = "business" | "rules" | "services" | "team" | "hours" | "bot" | "privacy";
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
// "45" or "45.50" in dollars; blank = no price shown. Returns cents, or null if it isn't a price.
const cents = (v: string) => (v === "" ? 0 : /^\d{1,5}(\.\d{1,2})?$/.test(v) ? Math.round(Number(v) * 100) : null);
const BOT_TOKEN = /^(\d{5,15}):[A-Za-z0-9_-]{30,60}$/;
// `edit` keeps that form open, so a mistake can be fixed where it was made.
// The browser keeps a copy of each page by its address, so without revalidatePath a second save in a row shows the old copy.
const done = (s: Section, code: string, edit?: string): never => {
  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/settings?s=${s}&m=${code}${edit ? `&edit=${edit}` : ""}`);
};
// For a KeepForm: something typed is wrong, and nothing was saved.
const wrong = (code: string) => ({ error: FLASH[code][0] });

async function staff(s: Section) {
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) return done(s, "denied");
  return { w: hub.workspace, owner: hub.role === "owner", supabase: await supabaseServer() };
}

// How the booking page looks. Owner only (the database says so too); the other settings are kept as they are.
export async function saveShopfront(f: FormData) {
  const { w, owner, supabase } = await staff("business");
  if (!owner) done("business", "owner");
  const shopfront = str(f, "shopfront");
  if (!Object.hasOwn(SHOPFRONTS, shopfront)) done("business", "failed");
  const { data: cur, error: e0 } = await supabase.from("workspaces").select("settings").eq("id", w.id).maybeSingle();
  if (e0 || !cur) done("business", "failed"); // never save over settings that didn't load
  const { data, error } = await supabase.from("workspaces").update({ settings: { ...((cur!.settings as object) ?? {}), shopfront } }).eq("id", w.id).select("id");
  if (error || !data?.length) done("business", "failed");
  revalidatePath("/dashboard", "layout"); // no redirect: the page stays where it is and the new one shows as "In use"
}

// The booking page's own line and links (settings.page). Owner only; the other settings are kept as they are.
export async function savePage(f: FormData): Promise<Mistake> {
  const { w, owner, supabase } = await staff("business");
  if (!owner) return wrong("owner");
  const line = str(f, "line");
  if (line.length > LINE_MAX) return wrong("toolong");
  const links: PageLink[] = [];
  for (let i = 0; i < MAX_LINKS; i++) {
    const name = str(f, `link_name_${i}`), typed = str(f, `link_url_${i}`);
    if (!name && !typed) continue;
    if (name.length > LINK_NAME_MAX) return wrong("toolong");
    const url = cleanUrl(typed);
    if (!url) return wrong("weblink");
    links.push({ name, url: url! });
  }
  const { data: cur, error: e0 } = await supabase.from("workspaces").select("settings").eq("id", w.id).maybeSingle();
  if (e0 || !cur) return wrong("failed"); // never save over settings that didn't load
  const { data, error } = await supabase.from("workspaces").update({ settings: { ...((cur!.settings as object) ?? {}), page: { line, links } } }).eq("id", w.id).select("id");
  done("business", error || !data?.length ? "failed" : "saved");
}

// The business's logo: owner or admin. A new logo is a new file; the old one can only be deleted once it is no longer in use.
export async function saveLogo(f: FormData) {
  const { w, supabase } = await staff("business");
  const file = f.get("logo");
  if (!(file instanceof File) || file.size === 0) return done("business", "logo_type");
  if (file.size > LOGO_MAX) return done("business", "logo_big");
  const body = new Uint8Array(await file.arrayBuffer()), kind = logoType(body);
  if (!kind) return done("business", "logo_type");
  const path = `${w.id}/${randomUUID()}.${kind.ext}`, store = supabase.storage.from(LOGOS);
  const put = await store.upload(path, body, { contentType: kind.type, upsert: false });
  if (put.error) return done("business", "logo_failed");
  const { data: old, error } = await supabase.rpc("set_business_logo", { p_workspace: w.id, p_path: path });
  if (error) { await store.remove([path]); return done("business", "logo_failed"); }
  if (old) await store.remove([old as string]); // if this fails, an unused file stays behind; the new logo is already in place
  done("business", "logo_on");
}
export async function removeLogo() {
  const { w, supabase } = await staff("business");
  const { data: old, error } = await supabase.rpc("set_business_logo", { p_workspace: w.id, p_path: null });
  if (error) return done("business", "logo_failed");
  if (old) await supabase.storage.from(LOGOS).remove([old as string]);
  done("business", "logo_off");
}

// Owner only (the database says so too). Changing the words changes what the dashboard, booking page and bot call things.
export async function saveBusiness(f: FormData): Promise<Mistake> {
  const { w, owner, supabase } = await staff("business");
  if (!owner) return wrong("owner");
  const name = str(f, "name");
  if (name.length < 2 || name.length > 80) return wrong("bizname");
  const address = str(f, "address"), phone = str(f, "phone"), hours = str(f, "hours"), slug = str(f, "slug").toLowerCase();
  if (address.length > 200 || hours.length > 200) return wrong("toolong");
  if (phone && !/^[0-9 +()-]{6,20}$/.test(phone)) return wrong("bizphone");
  if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) return wrong("slug");
  const whatsapp = str(f, "whatsapp");
  if (whatsapp && !whatsappOk(whatsapp)) return wrong("whatsapp");
  const { data: cur, error: e0 } = await supabase.from("workspaces").select("short_name,labels,settings").eq("id", w.id).maybeSingle();
  if (e0 || !cur) return wrong("failed"); // never save over settings that didn't load
  const labels: Record<string, string> = { ...((cur?.labels as Record<string, string>) ?? {}) };
  for (const [field, key] of WORDS) {
    if (!f.has(field)) continue; // the words are no longer edited here; leave what is saved untouched
    const word = str(f, field);
    if (word.length > 30) return wrong("toolong");
    if (word) labels[key] = word;
    else delete labels[key];
  }
  // the short name starts as a copy of the name; keep it in step unless someone gave it its own value
  const same = !cur?.short_name || cur.short_name === w.name;
  const { data, error } = await supabase.from("workspaces")
    .update({ name, address, phone, hours, slug, labels, settings: { ...((cur!.settings as object) ?? {}), whatsapp_number: whatsapp }, ...(same ? { short_name: name } : {}) }).eq("id", w.id).select("id");
  if (error) return wrong(error.message.includes("slug_key") ? "slug_taken" : error.message.includes("slug") ? "slug" : "failed");
  done("business", data?.length ? "saved" : "failed");
}
const WORDS: [string, string][] = [["w_provider", "provider"], ["w_providers", "providers"], ["w_client", "contact"], ["w_clients", "clients"], ["w_booking", "booking"], ["w_sessions", "sessions"], ["w_guardian", "guardian"]];

// The rules the bot and the booking page already follow; they live in workspaces.settings, next to keys this page doesn't own.
export async function saveRules(f: FormData): Promise<Mistake> {
  const { w, owner, supabase } = await staff("rules");
  if (!owner) return wrong("owner");
  const whole = (k: string, max: number) => {
    const v = str(f, k), n = Number(v);
    return /^\d{1,3}$/.test(v) && n <= max ? n : null;
  };
  const cutoff = whole("cutoff", 168), gap = whole("gap", 240), first = whole("remind1", 168), second = whole("remind2", 168);
  if (cutoff === null || gap === null || first === null || second === null) return wrong("number");
  const { data: cur, error: e1 } = await supabase.from("workspaces").select("settings").eq("id", w.id).single();
  if (e1) return wrong("failed");
  const reminders = [...new Set([first!, second!].filter((h) => h > 0))].sort((a, b) => b - a);
  const settings = { ...(cur!.settings as object), cancel_cutoff_hours: cutoff, buffer_between_bookings_min: gap, reminders_hours: reminders };
  const { data, error } = await supabase.from("workspaces").update({ settings }).eq("id", w.id).select("id");
  done("rules", error || !data?.length ? "failed" : "saved");
}

export async function savePrivacy(f: FormData): Promise<Mistake> {
  const { w, owner, supabase } = await staff("privacy");
  if (!owner) return wrong("owner");
  const pdpa_contact_name = str(f, "contact_name"), pdpa_contact_email = str(f, "contact_email");
  if (pdpa_contact_name.length > 80) return wrong("toolong");
  if (pdpa_contact_email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(pdpa_contact_email)) return wrong("email");
  const { data, error } = await supabase.from("workspaces").update({ pdpa_contact_name, pdpa_contact_email }).eq("id", w.id).select("id");
  done("privacy", error || !data?.length ? "failed" : "saved");
}

// Questions and answers the bot can give.
export async function saveFaq(f: FormData): Promise<Mistake> {
  const { w, supabase } = await staff("bot");
  const id = str(f, "id"), title = str(f, "title"), answer = str(f, "answer");
  if (id && !UUID.test(id)) return wrong("failed");
  if (!title || title.length > 120 || !answer || answer.length > 1000) return wrong("faq_len");
  const keywords = [...new Set(str(f, "keywords").split(",").map((k) => k.trim().toLowerCase().slice(0, 30)).filter(Boolean))].slice(0, 12);
  const row = { title, answer, keywords };
  const { data, error } = id
    ? await supabase.from("faq").update(row).eq("id", id).eq("workspace_id", w.id).select("id")
    : await supabase.from("faq").insert({ workspace_id: w.id, ...row }).select("id");
  done("bot", error || !data?.length ? "failed" : "saved");
}

export async function deleteFaq(f: FormData) {
  const { w, supabase } = await staff("bot");
  const id = str(f, "id");
  if (!UUID.test(id)) done("bot", "failed");
  const { data, error } = await supabase.from("faq").delete().eq("id", id).eq("workspace_id", w.id).select("id");
  done("bot", error || !data?.length ? "failed" : "saved");
}

// Adds a service, or changes one when `id` is sent. "At once" is only set when adding: bookings already made keep the rule they
// were booked under, so changing it later would mix the two.
export async function saveService(f: FormData): Promise<Mistake> {
  const { w, supabase } = await staff("services");
  const id = str(f, "id"), name = str(f, "name"), duration_min = Number(str(f, "duration")), price_cents = cents(str(f, "price"));
  if (id && !UUID.test(id)) return wrong("failed");
  if (name.length < 1 || name.length > 80) return wrong("name");
  if (!Number.isInteger(duration_min) || duration_min < 5 || duration_min > 480) return wrong("duration");
  if (price_cents === null) return wrong("price");
  const row = { name, duration_min, price_cents, is_trial: f.get("trial") === "on", description: str(f, "description").slice(0, 150) };
  if (id) {
    const { data, error } = await supabase.from("services").update(row).eq("id", id).eq("workspace_id", w.id).select("id");
    return done("services", error || !data?.length ? "failed" : "saved");
  }
  const capacity = Number(str(f, "capacity") || 1);
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100) return wrong("capacity");
  const { error } = await supabase.from("services").insert({ workspace_id: w.id, ...row, capacity });
  done("services", error ? "failed" : "service_added");
}

export async function setServiceActive(f: FormData) {
  const { w, supabase } = await staff("services");
  const id = str(f, "id");
  if (!UUID.test(id)) done("services", "failed");
  const { data, error } = await supabase.from("services").update({ active: str(f, "active") === "1" }).eq("id", id).eq("workspace_id", w.id).select("id");
  done("services", error || !data?.length ? "failed" : "saved");
}

// Adds a team member, or changes one when `id` is sent: their name and the services they do. Only active services are on the form,
// so links to hidden ones are left alone.
export async function saveProvider(f: FormData): Promise<Mistake> {
  const { w, supabase } = await staff("team");
  const name = str(f, "name"), sent = str(f, "id");
  let id = sent;
  if (sent && !UUID.test(sent)) return wrong("failed");
  if (!sent && w.type === "solo") return wrong("failed");
  if (name.length < 1 || name.length > 80) return wrong("name");
  const list = (k: string) => [...new Set(str(f, k).split(",").map((x) => x.trim().slice(0, 40)).filter(Boolean))].slice(0, 20);
  const profile = { name, subjects: list("subjects"), levels: list("levels"), bot_line: str(f, "bot_line").slice(0, 100), show_in_bot: f.get("show_in_bot") === "on" };
  if (sent) {
    const { data, error } = await supabase.from("providers").update(profile).eq("id", sent).eq("workspace_id", w.id).select("id");
    if (error || !data?.length) return wrong("failed");
  } else {
    const { data, error } = await supabase.from("providers").insert({ workspace_id: w.id, ...profile }).select("id").single();
    if (error || !data) return wrong("failed");
    id = data.id;
  }
  const [{ data: svcs, error: e1 }, { data: have, error: e2 }] = await Promise.all([
    supabase.from("services").select("id").eq("workspace_id", w.id).eq("active", true),
    supabase.from("provider_services").select("service_id").eq("provider_id", id),
  ]);
  if (e1 || e2) done("team", "links", id);
  const shown = new Set((svcs ?? []).map((s) => s.id)), cur = new Set((have ?? []).map((r) => r.service_id));
  const want = new Set(f.getAll("service").map(String).filter((s) => shown.has(s)));
  const add = [...want].filter((s) => !cur.has(s)), del = [...cur].filter((s) => shown.has(s) && !want.has(s));
  if (add.length) {
    const { error } = await supabase.from("provider_services").insert(add.map((service_id) => ({ provider_id: id, service_id })));
    if (error) done("team", "links", id);
  }
  if (del.length) {
    const { error } = await supabase.from("provider_services").delete().eq("provider_id", id).in("service_id", del);
    if (error) done("team", "links", id);
  }
  done("team", sent ? "saved" : "provider_added");
}

export async function setProviderActive(f: FormData) {
  const { w, supabase } = await staff("team");
  const id = str(f, "id");
  if (!UUID.test(id)) done("team", "failed");
  const { data, error } = await supabase.from("providers").update({ active: str(f, "active") === "1" }).eq("id", id).eq("workspace_id", w.id).select("id");
  done("team", error || !data?.length ? "failed" : "saved");
}

// Weekly hours for one provider: one or more windows per day (all blank = not working). 0 = Sunday, as the database counts.
export async function saveHours(f: FormData) {
  const { w, supabase } = await staff("hours");
  const provider = str(f, "provider");
  if (!UUID.test(provider)) done("hours", "failed");
  const rows: { workspace_id: string; provider_id: string; weekday: number; start_time: string; end_time: string }[] = [];
  for (let d = 0; d <= 6; d++) {
    const starts = f.getAll(`start_${d}`).map((v) => String(v).trim()), ends = f.getAll(`end_${d}`).map((v) => String(v).trim());
    const windows = starts.map((a, i) => [a, ends[i] ?? ""]).filter(([a, b]) => a || b);
    if (windows.some(([a, b]) => !TIME.test(a) || !TIME.test(b) || b <= a)) done("hours", "hours", provider);
    windows.sort((x, y) => x[0].localeCompare(y[0]));
    if (windows.some(([a], i) => i > 0 && a < windows[i - 1][1])) done("hours", "overlap", provider);
    for (const [a, b] of windows) rows.push({ workspace_id: w.id, provider_id: provider, weekday: d, start_time: a, end_time: b });
  }
  // The form says whose hours these are, so make sure it is someone in this business.
  const { data: person } = await supabase.from("providers").select("id").eq("id", provider).eq("workspace_id", w.id).maybeSingle();
  if (!person) done("hours", "failed");
  const { data: old, error: e0 } = await supabase.from("availability_rules").select("workspace_id,provider_id,weekday,start_time,end_time").eq("provider_id", provider).eq("workspace_id", w.id);
  if (e0) done("hours", "failed");
  const { error: e1 } = await supabase.from("availability_rules").delete().eq("provider_id", provider).eq("workspace_id", w.id);
  if (e1) done("hours", "failed");
  if (rows.length) {
    const { error: e2 } = await supabase.from("availability_rules").insert(rows);
    if (e2) { if (old?.length) await supabase.from("availability_rules").insert(old); done("hours", "failed"); } // put the old hours back
  }
  done("hours", "saved");
}

// The business's own Telegram bot. The token is checked with Telegram, then goes straight to the database's vault (set_channel):
// it is never logged, put in a web address or shown again. Only the owner may do this; the database checks that too.
export async function connectBot(f: FormData) {
  const { w, supabase } = await staff("bot");
  const token = str(f, "token"), botId = BOT_TOKEN.exec(token)?.[1];
  if (!botId) return done("bot", "bot_format");
  const { data: current, error: e0 } = await supabase.from("channels").select("external_id").eq("workspace_id", w.id).eq("type", "telegram");
  if (e0) done("bot", "failed");
  if (current?.some((c) => c.external_id !== botId)) done("bot", "bot_other"); // one bot per business: disconnect the old one first
  let known: boolean;
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/getMe`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (r.status >= 500 || r.status === 429) throw new Error("Telegram is busy");
    known = r.ok;
  } catch {
    return done("bot", "bot_offline");
  }
  if (!known) done("bot", "bot_unknown");
  const { error } = await supabase.rpc("set_channel", { p_workspace: w.id, p_type: "telegram", p_external_id: botId, p_token: token });
  done("bot", !error ? "bot_on" : /already connected/.test(error.message) ? "bot_taken" : /Only the owner/.test(error.message) ? "owner" : "failed");
}

// Whether staff may reply to parents from the Inbox (settings.inbox_replies). Owner only, like the other business settings. The bot
// carries each reply, so it needs an active one.
export async function saveReplies(f: FormData) {
  const { w, owner, supabase } = await staff("bot");
  if (!owner) done("bot", "owner");
  const on = str(f, "on") === "1";
  const { data: bots, error: e0 } = await supabase.from("channels").select("id").eq("workspace_id", w.id).eq("type", "telegram").eq("status", "active");
  if (e0) done("bot", "failed");
  if (on && !bots?.length) done("bot", "replies_bot");
  const { data: cur, error: e1 } = await supabase.from("workspaces").select("settings").eq("id", w.id).maybeSingle();
  if (e1 || !cur) done("bot", "failed"); // never save over settings that didn't load
  const { data, error } = await supabase.from("workspaces").update({ settings: { ...((cur!.settings as object) ?? {}), inbox_replies: on } }).eq("id", w.id).select("id");
  done("bot", error || !data?.length ? "failed" : on ? "replies_on" : "replies_off");
}
export async function disconnectBot(f: FormData) {
  const { w, supabase } = await staff("bot");
  const id = str(f, "id");
  if (!UUID.test(id)) done("bot", "failed");
  const { data } = await supabase.from("channels").select("id").eq("id", id).eq("workspace_id", w.id).maybeSingle();
  if (!data) done("bot", "failed");
  const { error } = await supabase.rpc("remove_channel", { p_channel: id });
  done("bot", !error ? "bot_off" : /Only the owner/.test(error.message) ? "owner" : "failed");
}
