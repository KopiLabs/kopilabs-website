// The themes of a business's booking page (/<slug>). One layout, different colours and letters. The owner picks one in Settings > Business.
// Saved in workspaces.settings.shopfront. Their colours are in src/app/(public)/[slug]/shopfront.css.
export const SHOPFRONTS = {
  clean: { name: "Clean", line: "White, in your colour." },
  bold: { name: "Bold", line: "Filled with your colour." },
  night: { name: "Night", line: "Dark, in your colour." },
  sunset: { name: "Sunset", line: "Orange into pink." },
  matcha: { name: "Matcha", line: "Calm green." },
  sky: { name: "Sky", line: "Light blue and yellow." },
} as const;
export type ShopfrontId = keyof typeof SHOPFRONTS;
// Whatever is saved, always give back one that can be drawn. The older looks (simple, shophouse, window, stall) land on Clean.
export const readShopfront = (raw: unknown): ShopfrontId => (typeof raw === "string" && Object.hasOwn(SHOPFRONTS, raw) ? (raw as ShopfrontId) : "clean");

// The owner's own words and links on that page. Saved in workspaces.settings.page.
export const MAX_LINKS = 5, LINE_MAX = 90, LINK_NAME_MAX = 40;
export type PageLink = { name: string; url: string };
export type PageInfo = { line: string; links: PageLink[] };

// "instagram.com/kopi" -> "https://instagram.com/kopi". Only normal web addresses: anything else (javascript:, a login in the address) is null.
export function cleanUrl(typed: string): string | null {
  const t = typed.trim();
  if (!t || t.length > 300 || /\s/.test(t)) return null;
  let u: URL;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`); } catch { return null; }
  if ((u.protocol !== "https:" && u.protocol !== "http:") || u.username || u.password || !/\.[a-z][a-z0-9-]+$/i.test(u.hostname)) return null;
  return u.href;
}

// Whatever is saved, always give back something safe to show.
export function readPage(raw: unknown): PageInfo {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const links = (Array.isArray(r.links) ? r.links : []).flatMap((l): PageLink[] => {
    const url = typeof l?.url === "string" ? cleanUrl(l.url) : null;
    return url ? [{ url, name: typeof l.name === "string" ? l.name.slice(0, LINK_NAME_MAX) : "" }] : [];
  }).slice(0, MAX_LINKS);
  return { line: typeof r.line === "string" ? r.line.slice(0, LINE_MAX) : "", links };
}

const SOCIAL = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", youtube: "YouTube" } as const;
export type SocialId = keyof typeof SOCIAL;
const host = (url: string) => new URL(url).hostname.replace(/^(www|m)\./, "");
export function socialOf(url: string): { id: SocialId; name: string } | null {
  const h = host(url), id = h === "youtu.be" ? "youtube" : h === "fb.com" ? "facebook" : (Object.keys(SOCIAL) as SocialId[]).find((k) => h === `${k}.com` || h.endsWith(`.${k}.com`));
  return id ? { id, name: SOCIAL[id] } : null;
}
export const linkName = (l: PageLink) => l.name || socialOf(l.url)?.name || host(l.url);

// "Kanina Center" -> KC, for a business without a logo
export const initials = (n: string) => (n.match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 2).map((w) => [...w][0]).join("").toUpperCase() || "K";

export type ShopService = { name: string; price_cents: number; duration_min: number };
// The next times that are really free, for one service: { day: "Sat", time: "10 am" }. null when there are none, or they didn't load.
export type NextFree = { service: string; times: { day: string; time: string }[] } | null;
export type Shop = {
  name: string; kind: string; address: string; hours: string; phone: string; look: unknown; shopfront: ShopfrontId;
  services: ShopService[]; telegram: string | null; whatsapp: string | null; page: PageInfo; next: NextFree;
  logo: string | null; // its address; null = show the initials
};
