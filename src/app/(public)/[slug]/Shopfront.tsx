// A business's booking page: one layout, in the themes of src/lib/shopfronts.ts (their colours are in shopfront.css).
// Used by the page itself and, small and not clickable, by the picker in Settings > Business.
import type { CSSProperties, ReactNode } from "react";
import { Bricolage_Grotesque, Fredoka, Young_Serif } from "next/font/google";
import { lookVars, readLook } from "@/lib/calendar-look";
import { linkName, socialOf, type Shop, type ShopService, type SocialId } from "@/lib/shopfronts";
import "./shopfront.css";

const bricolage = Bricolage_Grotesque({ subsets: ["latin"], display: "swap", preload: false, variable: "--f-main" });
const fredoka = Fredoka({ subsets: ["latin"], display: "swap", preload: false, variable: "--f-round" });
const serif = Young_Serif({ subsets: ["latin"], weight: "400", display: "swap", preload: false, variable: "--f-serif" });

const Telegram = () => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M21.9 4.3 18.7 19.4c-.2 1.1-.9 1.3-1.8.8l-4.9-3.6-2.4 2.3c-.3.3-.5.5-1 .5l.4-5 9.1-8.2c.4-.4-.1-.6-.6-.2L6.2 13l-4.8-1.5c-1.1-.3-1.1-1.1.2-1.6L20.5 2.7c.9-.3 1.7.2 1.4 1.6Z" /></svg>;
const WhatsApp = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden><path d="M12 3a9 9 0 0 0-7.7 13.6L3 21l4.5-1.2A9 9 0 1 0 12 3Z" /><path d="M9 7.8c-.9.5-1.2 1.4-.9 2.5.7 2.6 2.9 4.9 5.6 5.7 1.1.3 2-.1 2.5-1l-2.1-1.4-1.1.9c-1.2-.5-2.2-1.5-2.7-2.7l.9-1L9 7.8Z" fill="currentColor" stroke="none" /></svg>;

// The small line drawings beside each row.
const ICONS: Record<SocialId | "tag" | "pin" | "clock" | "link", string> = {
  tag: "M4 4h8l8.500 8.500-8 8L4 12ZM8 8h.01", pin: "M12 21s7-6.200 7-11.500a7 7 0 0 0-14 0C5 14.800 12 21 12 21ZM14.500 9.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0Z",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3.300 2", link: "M10 14a4 4 0 0 0 5.700 0l3.500-3.500a4 4 0 0 0-5.700-5.700L12.300 6M14 10a4 4 0 0 0-5.700 0l-3.500 3.500a4 4 0 0 0 5.700 5.700l1.200-1.200",
  instagram: "M8.500 3.500h7a5 5 0 0 1 5 5v7a5 5 0 0 1-5 5h-7a5 5 0 0 1-5-5v-7a5 5 0 0 1 5-5ZM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM17 7h.01",
  facebook: "M14 21v-8h3l.5-3.500H14V7.500c0-1 .5-1.800 1.800-1.800h1.900V3h-2.800c-2.900 0-4.400 1.800-4.400 4.200v2.300H8V13h2.500v8Z",
  tiktok: "M13 3v12.200a3.600 3.600 0 1 1-3.600-3.600M13 3c.3 3 2.300 5 5.500 5.200", youtube: "M6 5.500h12a3.500 3.500 0 0 1 3.500 3.500v6a3.500 3.500 0 0 1-3.500 3.500H6A3.500 3.500 0 0 1 2.500 15V9A3.500 3.500 0 0 1 6 5.500ZM10 9l5 3-5 3Z",
};
const Icon = ({ d, cls = "ic" }: { d: string; cls?: string }) => <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;
const Go = () => <Icon cls="go" d="m9 5 7 7-7 7" />;
// The dashboard's "Plain" theme is white, and "Kopi O" nearly black: both need a colour for the page to stand on.
const PLAIN = { "--c-band": "#2a1a12", "--c-tint": "#f6f3ef", "--c-line": "#e2dcd5" };
const GOLD = { "--sun": "#f2c57a" };

// A price of 0 means the owner left it empty, not that it is free, so nothing is shown.
const price = (s: ShopService) => (s.price_cents > 0 ? `$${s.price_cents % 100 ? (s.price_cents / 100).toFixed(2) : s.price_cents / 100}` : "");
// "Kanina Center" -> KC
const initials = (n: string) => (n.match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 2).map((w) => [...w][0]).join("").toUpperCase() || "K";

// demo: in Settings, where nothing may be clicked and the page already has its own heading.
export function Shopfront({ shop, demo = false }: { shop: Shop; demo?: boolean }) {
  const look = readLook(shop.look);
  const ways = [
    shop.telegram && { id: "tg", href: shop.telegram, name: "Telegram", line: "Pick a time in the chat", icon: <Telegram /> },
    shop.whatsapp && { id: "wa", href: shop.whatsapp, name: "WhatsApp", line: "Message our team", icon: <WhatsApp /> },
  ].filter((w) => !!w);
  const Name = demo ? "div" : "h1";
  const link = (w: (typeof ways)[number], cls: string, inside: ReactNode) => demo
    ? <span key={w.id} className={`${cls} ${w.id}`}>{inside}</span>
    : <a key={w.id} className={`${cls} ${w.id}`} href={w.href}>{inside}</a>;

  // the business's own links: they open in a new tab, and we don't vouch for them
  const out = (href: string, cls: string, inside: ReactNode, label?: string) => demo
    ? <span key={href} className={cls}>{inside}</span>
    : <a key={href} className={cls} href={href} target="_blank" rel="noopener noreferrer nofollow ugc" aria-label={label}>{inside}</a>;
  // a social link without words of its own is a small round icon at the bottom; every other link is a row
  const isIcon = (l: Shop["page"]["links"][number]) => !l.name && !!socialOf(l.url);
  const icons = shop.page.links.filter(isIcon), rows = shop.page.links.filter((l) => !isIcon(l));
  const cheapest = price(shop.services.filter((s) => s.price_cents > 0).sort((a, b) => a.price_cents - b.price_cents)[0] ?? { name: "", price_cents: 0, duration_min: 0 });

  const name = <Name className="name">{shop.name}</Name>;
  const none = ways.length === 0 && (
    <p className="none">Chat booking is coming soon. {shop.phone ? <>Please call <a href={`tel:${shop.phone.replace(/[^\d+]/g, "")}`}>{shop.phone}</a>.</> : "Please contact us directly."}</p>
  );
  const foot = !demo && <p className="legal">Booking by <a href="/">Kopi Labs</a>. <a href="/privacy.html">Privacy notice</a></p>;

  return (
    <div className={`door s-${shop.shopfront} ${bricolage.variable} ${fredoka.variable} ${serif.variable}`} style={{ ...lookVars(look), ...(look.theme === "plain" ? { ...PLAIN, ...GOLD } : look.theme === "kopio" ? GOLD : {}) } as CSSProperties}>
      <div className="shop">
        <div className="logo" aria-hidden>{initials(shop.name)}</div>
        {name}
        {shop.page.line && <p className="line">{shop.page.line}</p>}
        {none}
        {ways.map((w, i) => link(w, i === 0 ? "book" : "row", i === 0 ? (
          <>
            <span className="say">{w.icon}<span><b>Book on {w.name}</b><small>{w.line}</small></span><Go /></span>
            {shop.next && <span className="free"><small>Next free for {shop.next.service}</small><span>{shop.next.times.map((t) => <i key={t.day + t.time}><b>{t.day}</b>{t.time}</i>)}</span></span>}
          </>
        ) : <>{w.icon}<span><b>Book on {w.name}</b><small>{w.line}</small></span><Go /></>))}
        {shop.services.length > 0 && (
          <details className="menu">
            <summary className="row"><Icon d={ICONS.tag} /><span><b>{shop.kind === "tuition" ? "Lessons" : "Services"}{cheapest ? " and prices" : ""}</b>{cheapest && <small>From {cheapest}</small>}</span><Go /></summary>
            <ul>{shop.services.map((s, i) => <li key={i}><span><b>{s.name}</b><small>{s.duration_min} min</small></span><i>{price(s)}</i></li>)}</ul>
          </details>
        )}
        {shop.address && out(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(shop.address)}`, "row", <><Icon d={ICONS.pin} /><span><b>Find us</b><small>{shop.address}</small></span><Go /></>)}
        {shop.hours && <div className="row"><Icon d={ICONS.clock} /><span><b>Opening hours</b><small>{shop.hours}</small></span></div>}
        {rows.map((l) => out(l.url, "row", <><Icon d={ICONS[socialOf(l.url)?.id ?? "link"]} /><span><b>{linkName(l)}</b></span><Go /></>))}
        {icons.length > 0 && <div className="social">{icons.map((l) => out(l.url, "dot", <Icon d={ICONS[socialOf(l.url)!.id]} />, linkName(l)))}</div>}
        {foot}
      </div>
    </div>
  );
}
