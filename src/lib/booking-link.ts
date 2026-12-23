// A business's booking link (/<slug>): the page where a customer picks Telegram or WhatsApp, and its QR code. Server only.
import { unstable_cache } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import QRCode from "qrcode";
import { rpc } from "./db";
import { readShopfront, type Shop, type ShopService } from "./shopfronts";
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

export type BookingDoor = Shop & { preview: boolean };

// What customers can book, trial lessons first.
export const shopServices = (all: (ShopService & { is_trial: boolean; active: boolean })[]): ShopService[] =>
  all.filter((s) => s.active).sort((a, b) => Number(b.is_trial) - Number(a.is_trial) || a.name.localeCompare(b.name)).map(({ name, price_cents, duration_min }) => ({ name, price_cents, duration_min }));

// A laptop without the server key can't open the page as a customer. There, staff see their own business's page through their own login.
export const previewOnly = () => !process.env.SUPABASE_SERVICE_ROLE_KEY;

// What the page shows. null = no business has this link.
// Telegram: the business's own bot if it is on (told where the customer came from), else the shared Kopi Labs bot (told which business).
export async function bookingDoor(slug: string, from: string): Promise<BookingDoor | null> {
  if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/i.test(slug)) return null;
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url) throw new Error("Server is not configured");
  const preview = previewOnly();
  const db = key ? createClient(url, key, { auth: { persistSession: false } }) : await supabaseServer();
  const [biz, shared] = await Promise.all([
    db.from("workspaces").select("name,slug,template,address,hours,phone,settings,services(name,price_cents,duration_min,is_trial,active),channels!channels_workspace_id_fkey(id,type,status)").eq("slug", slug.toLowerCase()).maybeSingle(),
    db.from("channels").select("id").is("workspace_id", null).eq("type", "telegram").eq("status", "active").order("created_at").limit(1),
  ]);
  if (preview && biz.error) return null; // logged out: the page asks them to log in
  if (biz.error || shared.error) throw new Error("The booking page didn't load");
  if (!biz.data) return null;
  const b = biz.data, settings = (b.settings ?? {}) as { calendar_look?: unknown; whatsapp_number?: unknown; shopfront?: unknown };
  const own = b.channels.find((c) => c.type === "telegram" && c.status === "active")?.id as string | undefined;
  const channel = own ?? (shared.data[0]?.id as string | undefined);
  const bot = channel && !preview ? await botUsername(channel).catch(() => "") : "";
  const number = typeof settings.whatsapp_number === "string" ? whatsappNumber(settings.whatsapp_number) : null;
  return {
    name: b.name, address: b.address ?? "", hours: b.hours ?? "", phone: b.phone ?? "", look: settings.calendar_look,
    kind: b.template ?? "general", shopfront: readShopfront(settings.shopfront), services: shopServices(b.services),
    preview,
    telegram: preview ? "#" : bot ? `https://t.me/${bot}?start=${own ? (/^[a-z0-9-]{1,24}$/.test(from) ? from : "web") : b.slug}` : null,
    whatsapp: number ? `https://wa.me/${number}?text=${encodeURIComponent(`Hi ${b.name}, I'd like to book.`)}` : null,
  };
}
