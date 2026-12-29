// A business's booking link (/<slug>): the page where a customer picks Telegram or WhatsApp, and its QR code. Server only.
import { unstable_cache } from "next/cache";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import QRCode from "qrcode";
import { rpc } from "./db";
import { logoType, logoUrl } from "./logo";
import { readPage, readShopfront, type NextFree, type Shop, type ShopService } from "./shopfronts";
import { supabaseServer } from "./supabase";

// wa.me wants the country code and digits only. A bare 8-digit number is a Singapore one, and only mobiles (8 or 9) have WhatsApp.
export function whatsappNumber(typed: string): string | null {
  const d = typed.replace(/\D/g, "");
  if (!/^[0-9 +()-]*$/.test(typed)) return null;
  if (/^[89]\d{7}$/.test(d)) return `65${d}`;
  return typed.trim().startsWith("+") && /^[1-9]\d{8,14}$/.test(d) ? d : null;
}
export const whatsappOk = (typed: string) => whatsappNumber(typed) !== null;

// The QR code as a picture big enough to print. ?from=qr lets the business's own bot note how the customer came.
export const bookingQr = (link: string) => QRCode.toDataURL(`${link}?from=qr`, { width: 1024, margin: 4, errorCorrectionLevel: "M" });

// A bot's @username, which its link needs. We only store the bot's number, so ask Telegram, at most once an hour for each bot.
// The token never leaves this function. An error is not remembered, so the next visit asks again.
const botUsername = unstable_cache(async (channel: string): Promise<string> => {
  const token = await rpc<string | null>("get_channel_token", { p_channel: channel });
  if (!token) return "";
  const r = await fetch(`https://api.telegram.org/bot${token}/getMe`, { cache: "no-store", signal: AbortSignal.timeout(4000) }).catch(() => null);
  if (!r || r.status >= 500 || r.status === 429) throw new Error("Telegram didn't answer");
  const name = r.ok ? ((await r.json()) as { result?: { username?: string } }).result?.username : "";
  return name && /^\w{3,64}$/.test(name) ? name : "";
}, ["bot-username"], { revalidate: 3600 });

// The booking page is open to everyone, and the logo's own address holds the business's id. So the picture itself goes in the page, not its
// address. A new logo is a new file, so a copy can be kept. If it can't be fetched, the page shows the initials.
const LOGO_INLINE = 1024 * 1024;
const logoPicture = unstable_cache(async (address: string): Promise<string> => {
  const r = await fetch(address, { cache: "no-store", signal: AbortSignal.timeout(4000) });
  if (!r.ok) throw new Error("The logo didn't load"); // not remembered, so the next visit tries again
  const body = new Uint8Array(await r.arrayBuffer()), kind = logoType(body);
  return kind && body.length <= LOGO_INLINE ? `data:${kind.type};base64,${Buffer.from(body).toString("base64")}` : "";
}, ["logo-picture"], { revalidate: 86_400 });

export type BookingDoor = Shop & { preview: boolean };

// What customers can book, trial lessons first.
type Listed = ShopService & { id: string; is_trial: boolean; active: boolean };
const listed = (all: Listed[]) => all.filter((s) => s.active).sort((a, b) => Number(b.is_trial) - Number(a.is_trial) || a.name.localeCompare(b.name));
export const shopServices = (all: Listed[]): ShopService[] => listed(all).map(({ name, price_cents, duration_min }) => ({ name, price_cents, duration_min }));

// "Today" and "4 pm", "Sat" and "10:30 am", or "Sat 9 Jan" when it is a week or more away. In the business's own time zone.
export function sayTime(at: string, now: Date, timeZone: string): { day: string; time: string } {
  const part = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-SG", { timeZone, ...o }).format(d);
  const day = (d: Date) => Date.parse(new Intl.DateTimeFormat("en-CA", { timeZone }).format(d)) / 86_400_000;
  const d = new Date(at), away = day(d) - day(now);
  const time = part(d, { hour: "numeric", minute: "2-digit", hour12: true }).replace(":00", "").replace(/\u202f/g, " ").toLowerCase();
  const week = part(d, { weekday: "short" });
  return { day: away === 0 ? "Today" : away < 7 ? week : `${week} ${part(d, { day: "numeric", month: "short" })}`, time };
}
// Three to show: the first free time on three different days, or more from the same days when there are fewer.
export function pickTimes(starts: string[], timeZone: string): string[] {
  const all = [...new Set(starts)].sort((a, b) => Date.parse(a) - Date.parse(b));
  const day = (s: string) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(s));
  const first = all.filter((s, i) => i === 0 || day(s) !== day(all[i - 1])).slice(0, 3);
  return [...first, ...all.filter((s) => !first.includes(s)).slice(0, 3 - first.length)].sort((a, b) => Date.parse(a) - Date.parse(b));
}
// The next free times in the coming two weeks, for the first service (trial first) that has any. The database works them out, the same
// way as for the bot. The page must open even if this fails, so any problem is just "no times shown".
export async function nextFree(db: Pick<SupabaseClient, "rpc">, all: Listed[], timeZone: string): Promise<NextFree> {
  try {
    const now = new Date(), date = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(d);
    const tries = await Promise.all(listed(all).slice(0, 3).map(async (s) => {
      const { data, error } = await db.rpc("bookable_times", { p_service: s.id, p_from: date(now), p_to: date(new Date(+now + 13 * 86_400_000)) }).order("start_at").abortSignal(AbortSignal.timeout(3000));
      return { service: s.name, starts: error ? [] : (data as { start_at: string }[]).map((t) => t.start_at).filter((t) => Date.parse(t) > +now) };
    }));
    const hit = tries.find((t) => t.starts.length > 0);
    return hit ? { service: hit.service, times: pickTimes(hit.starts, timeZone).map((t) => sayTime(t, now, timeZone)) } : null;
  } catch { return null; }
}

// A laptop without the server key can't open the page as a customer. There, staff see their own business's page through their own login.
export const previewOnly = () => !process.env.SUPABASE_SERVICE_ROLE_KEY;

// What the page shows. null = no business has this link.
// Telegram: only the business's own bot, when it is on (told where the customer came from). With none, no Telegram button: the shared
// Kopi Labs bot can't take a business's bookings yet (it isn't run on the live backend), so it would answer nothing useful.
export async function bookingDoor(slug: string, from: string): Promise<BookingDoor | null> {
  if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/i.test(slug)) return null;
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url) throw new Error("Server is not configured");
  const preview = previewOnly();
  const db = key ? createClient(url, key, { auth: { persistSession: false } }) : await supabaseServer();
  const biz = await db.from("workspaces").select("id,name,slug,template,timezone,address,hours,phone,settings,branding,services(id,name,price_cents,duration_min,is_trial,active),channels!channels_workspace_id_fkey(id,type,status)").eq("slug", slug.toLowerCase()).maybeSingle();
  if (preview && biz.error) return null; // logged out: the page asks them to log in
  if (biz.error) throw new Error("The booking page didn't load");
  if (!biz.data) return null;
  const b = biz.data, settings = (b.settings ?? {}) as { calendar_look?: unknown; whatsapp_number?: unknown; shopfront?: unknown; page?: unknown };
  const own = b.channels.find((c) => c.type === "telegram" && c.status === "active")?.id as string | undefined;
  const services = shopServices(b.services), tz = b.timezone || "Asia/Singapore";
  // Free times are kept for a minute, so a busy link doesn't ask the database for every visitor.
  const free = () => nextFree(db, b.services, tz);
  const address = logoUrl(b.id, b.branding);
  const [bot, next, logo] = await Promise.all([
    own && !preview ? botUsername(own).catch(() => "") : "",
    preview ? free() : unstable_cache(free, ["next-free", b.id], { revalidate: 60 })(),
    address ? logoPicture(address).catch(() => "") : "",
  ]);
  const number = typeof settings.whatsapp_number === "string" ? whatsappNumber(settings.whatsapp_number) : null;
  return {
    name: b.name, address: b.address ?? "", hours: b.hours ?? "", phone: b.phone ?? "", look: settings.calendar_look,
    kind: b.template ?? "general", shopfront: readShopfront(settings.shopfront), services, page: readPage(settings.page), next, logo: logo || null,
    preview,
    telegram: preview ? (own ? "#" : null) : bot ? `https://t.me/${bot}?start=${/^[a-z0-9-]{1,24}$/.test(from) ? from : "web"}` : null,
    whatsapp: number ? `https://wa.me/${number}?text=${encodeURIComponent(`Hi ${b.name}, I'd like to book.`)}` : null,
  };
}
