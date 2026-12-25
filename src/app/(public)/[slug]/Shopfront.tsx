// The booking page's drawing, in four styles. Used by the page itself and, small and not clickable, by the picker in Settings > Business.
import type { ReactNode } from "react";
import { Chonburi, Gabarito, Lilita_One } from "next/font/google";
import { lookVars, readLook } from "@/lib/calendar-look";
import type { Shop, ShopService } from "@/lib/shopfronts";
import "./shopfront.css";

const chonburi = Chonburi({ subsets: ["latin"], weight: "400", display: "swap", preload: false, variable: "--f-shophouse" });
const gabarito = Gabarito({ subsets: ["latin"], weight: "800", display: "swap", preload: false, variable: "--f-window" });
const lilita = Lilita_One({ subsets: ["latin"], weight: "400", display: "swap", preload: false, variable: "--f-stall" });

const Telegram = () => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M21.9 4.3 18.7 19.4c-.2 1.1-.9 1.3-1.8.8l-4.9-3.6-2.4 2.3c-.3.3-.5.5-1 .5l.4-5 9.1-8.2c.4-.4-.1-.6-.6-.2L6.2 13l-4.8-1.5c-1.1-.3-1.1-1.1.2-1.6L20.5 2.7c.9-.3 1.7.2 1.4 1.6Z" /></svg>;
const WhatsApp = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden><path d="M12 3a9 9 0 0 0-7.7 13.6L3 21l4.5-1.2A9 9 0 1 0 12 3Z" /><path d="M9 7.8c-.9.5-1.2 1.4-.9 2.5.7 2.6 2.9 4.9 5.6 5.7 1.1.3 2-.1 2.5-1l-2.1-1.4-1.1.9c-1.2-.5-2.2-1.5-2.7-2.7l.9-1L9 7.8Z" fill="currentColor" stroke="none" /></svg>;

// Things standing in the window, by kind of business (the ids in src/lib/industries.ts). Each is drawn on a 100 x 60 shelf.
const LEAVES = <><path d="M30 60C22 40 8 38 3 42c4 13 15 19 27 18ZM30 60c0-22 13-33 24-31 1 16-10 28-24 31ZM30 60C24 38 26 20 32 10c8 14 8 34-2 50Z" fill="#4b7a45" /><path d="M14 58h32l-4 32H18Z" fill="#a9512f" /></>;
const Plant = () => <svg viewBox="0 0 60 90" aria-hidden>{LEAVES}</svg>;
const CUP = <><path d="M60 38h26v14a8 8 0 0 1-8 7H68a8 8 0 0 1-8-7Z" fill="#fffaf0" /><path d="M86 42c9-1 9 11 0 10" fill="none" stroke="#fffaf0" strokeWidth="3.5" /><path d="M60 44h26" stroke="#2f6f8f" strokeWidth="3" /></>;
const THINGS: Record<string, ReactNode> = {
  tuition: <><rect x="12" y="50" width="34" height="9" rx="1" fill="#b23a2b" /><rect x="15" y="41" width="30" height="9" rx="1" fill="#2f6f8f" /><rect x="11" y="32" width="32" height="9" rx="1" fill="#e9a83a" /><circle cx="72" cy="38" r="15" fill="#4f93a8" /><path d="M62 32q8-7 13 0t10 2M60 42q9 5 14 1t11 2" stroke="#d8eacb" strokeWidth="4" fill="none" /><path d="M72 53v4M62 58h20" stroke="#5b3a1e" strokeWidth="3" /></>,
  salon: <><rect x="16" y="30" width="15" height="29" rx="3" fill="#c7587f" /><rect x="20" y="23" width="7" height="8" fill="#5b3a1e" /><rect x="36" y="38" width="13" height="21" rx="3" fill="#6b8f71" /><rect x="39" y="32" width="7" height="7" fill="#5b3a1e" /><ellipse cx="74" cy="32" rx="14" ry="18" fill="#eaf6f7" stroke="#8a5a2b" strokeWidth="3.5" /><path d="M74 50v7M64 58h20" stroke="#8a5a2b" strokeWidth="3.5" /></>,
  clinic: <><rect x="14" y="26" width="34" height="33" rx="4" fill="#fffaf0" /><path d="M31 34v17M22.5 42.5h17" stroke="#b23a2b" strokeWidth="6" /><rect x="62" y="38" width="15" height="21" rx="3" fill="#4f93a8" /><rect x="61" y="32" width="17" height="7" rx="2" fill="#fffaf0" /><rect x="81" y="46" width="11" height="13" rx="3" fill="#e9a83a" /><rect x="80" y="41" width="13" height="6" rx="2" fill="#fffaf0" /></>,
  design: <><path d="M22 58h20l3-20H19Z" fill="#2f6f8f" /><path d="M25 38 20 14M32 38V10M39 38l6-22" stroke="#e9a83a" strokeWidth="4" strokeLinecap="round" /><path d="M62 32 74 14l12 18Z" fill="#b23a2b" /><path d="M74 32v25M64 58h20" stroke="#5b3a1e" strokeWidth="3" /></>,
  general: <><g transform="translate(8 2) scale(.63)">{LEAVES}</g>{CUP}</>,
};
const SIGNS: Record<string, string> = {
  tuition: "M4 5.5C7 4 10 4.3 12 6c2-1.7 5-2 8-.5V19c-3-1.3-6-1-8 .7-2-1.7-5-2-8-.7ZM12 6v13.5",
  salon: "M9.3 17.5a2.8 2.8 0 1 1-5.6 0 2.8 2.8 0 0 1 5.6 0ZM20.3 17.5a2.8 2.8 0 1 1-5.6 0 2.8 2.8 0 0 1 5.6 0ZM8.3 15.3 17 3.5M15.7 15.3 7 3.5",
  clinic: "M9 4h6v5h5v6h-5v5H9v-5H4V9h5Z",
  design: "M4 20 15.5 8.5M14 4l6 6-3 3-6-6ZM4 20l1-4 3 3Z",
  general: "M4 9.5 5.5 4h13L20 9.5M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M5.5 12.5V20h13v-7.5M10 20v-4.5h4V20",
};
const Cat = () => <svg className="cat" viewBox="0 0 80 42" aria-hidden><path d="M10 40c-4-14 8-24 26-24 4 0 7 0 10 1l3-9 7 6h6l7-6 2 12c4 8 0 16-7 18-6 2-48 2-54 2Z" fill="#e39a4b" /><path d="M22 18l3 9M31 16l2 9M40 16l0 9" stroke="#b86d26" strokeWidth="3" strokeLinecap="round" /><path d="M53 24q2 2 4 0M63 24q2 2 4 0M59 28l1 1 1-1" stroke="#3a1f0c" strokeWidth="1.8" fill="none" strokeLinecap="round" /><path d="M12 38c12 3 26 1 32-3" stroke="#b86d26" strokeWidth="4" fill="none" strokeLinecap="round" /></svg>;

// The "Plain" theme is white, and a shopfront needs a colour to be seen.
const PLAIN = { "--c-band": "#2a1a12", "--c-mark": "#2a1a12", "--c-on": "#ffffff", "--c-tint": "#f6f3ef", "--c-line": "#e2dcd5" };

// A price of 0 means the owner left it empty, not that it is free, so nothing is shown.
const price = (s: ShopService) => (s.price_cents > 0 ? `$${s.price_cents % 100 ? (s.price_cents / 100).toFixed(2) : s.price_cents / 100}` : "");
const small = (s: ShopService) => [price(s), `${s.duration_min} min`].filter(Boolean).join(", ");
const SHOWN = 4;

// "Kanina Center" -> KC, for the hanging sign
const initials = (n: string) => (n.match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 2).map((w) => [...w][0]).join("").toUpperCase() || "K";

// demo: in Settings, where nothing may be clicked and the page already has its own heading.
export function Shopfront({ shop, demo = false }: { shop: Shop; demo?: boolean }) {
  const look = readLook(shop.look), style = shop.shopfront;
  const services = shop.services.slice(0, SHOWN), left = shop.services.length - services.length;
  const things = THINGS[shop.kind] ?? THINGS.general;
  const ways = [
    shop.telegram && { id: "tg", href: shop.telegram, name: "Telegram", line: "Pick a time in the chat", icon: <Telegram /> },
    shop.whatsapp && { id: "wa", href: shop.whatsapp, name: "WhatsApp", line: "Message our team", icon: <WhatsApp /> },
  ].filter((w) => !!w);
  const Name = demo ? "div" : "h1";
  const link = (w: (typeof ways)[number], cls: string, inside: ReactNode) => demo
    ? <span key={w.id} className={`${cls} ${w.id}`}>{inside}</span>
    : <a key={w.id} className={`${cls} ${w.id}`} href={w.href}>{inside}</a>;

  const name = <Name className="name">{shop.name}</Name>;
  const more = left > 0 && <p className="rest">and {left} more in the chat</p>;
  const none = ways.length === 0 && (
    <p className="none">You can&apos;t book from this page yet. {shop.phone ? <>Please call <a href={`tel:${shop.phone.replace(/[^\d+]/g, "")}`}>{shop.phone}</a>.</> : "Please contact us directly."}</p>
  );
  const buttons = <>{none}{ways.map((w) => link(w, "way", <>{w.icon}<span><b>Book on {w.name}</b><small>{w.line}</small></span>{style === "simple" && <svg className="go" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m9 5 7 7-7 7" /></svg>}</>))}</>;
  const about = (shop.hours || shop.address) && <div className="about">{shop.hours && <p>{shop.hours}</p>}{shop.address && <p>{shop.address}</p>}</div>;
  const foot = !demo && <p className="legal">Booking by <a href="/">Kopi Labs</a>. <a href="/privacy.html">Privacy notice</a></p>;

  return (
    <div className={`door s-${style} ${chonburi.variable} ${gabarito.variable} ${lilita.variable}`} style={{ ...lookVars(look), ...(look.theme === "plain" ? PLAIN : {}) }}>
      {style === "simple" && (
        <>
          <div className="awn" aria-hidden><div className="cloth" /><div className="flap" /></div>
          <div className="shop">
            <div className="hang" aria-hidden><span>{initials(shop.name)}</span></div>
            {name}
            {ways.length > 0 && <p className="lead">{ways.length > 1 ? "How would you like to book?" : ways[0].id === "tg" ? "Book in a chat, any time." : "Message us to book."}</p>}
            {buttons}
            {(services.length > 0 || about) && (
              <div className="board">
                {services.length > 0 && <ul>{services.map((s, i) => <li key={i}><span><b>{s.name}</b><small>{s.duration_min} min</small></span>{price(s) && <><u aria-hidden /><i>{price(s)}</i></>}</li>)}</ul>}
                {more}
                {about}
              </div>
            )}
          </div>
          <div className="ground"><div className="tiles" aria-hidden />{foot}</div>
        </>
      )}
      {style === "shophouse" && (
        <>
          <div className="shop">
            <div className="roof" aria-hidden /><div className="eave" aria-hidden />
            {services.length > 0 && (
              <div className="up">
                <ul className="panes">
                  {services.map((s, i) => <li key={i} className="pane"><div className="glass"><b>{s.name}</b><span>{small(s)}</span></div></li>)}
                  {services.length % 2 === 1 && <li className="pane" aria-hidden><div className="shut" /></li>}
                </ul>
                {more}
              </div>
            )}
            <div className="tiles" aria-hidden />
            <div className="sign">{name}</div>
            <div className="awning" aria-hidden />
            <div className={`street n${ways.length}`}>
              {none}
              {ways.length === 1 && <div className="side"><Plant /></div>}
              {ways.map((w) => link(w, "leaf", <><span className="pn">{w.icon}</span><span className="lb">Book on <b>{w.name}</b></span></>))}
              {ways.length === 1 && <div className="side"><Plant /></div>}
            </div>
          </div>
          <div className="ground"><Cat />{about}{foot}</div>
        </>
      )}
      {style === "window" && (
        <>
          <div className="shop">
            <div className="sign">{name}</div>
            <div className="box" aria-hidden />
            <div className="win">
              {services.length > 0 && <ul className={`tags${services.length === 1 ? " one" : ""}`}>{services.map((s, i) => <li key={i}><div className="card"><b>{s.name}</b><span>{small(s)}</span></div></li>)}</ul>}
              {more}
              <svg className="ledge" viewBox="0 0 300 62" aria-hidden><g transform="translate(10 2)">{things}</g><g transform="translate(236 0) scale(.68)">{LEAVES}</g></svg>
              <div className="shine" aria-hidden />
            </div>
            <div className="sill" aria-hidden />
            {buttons}
          </div>
          <div className="ground">{about}{foot}</div>
        </>
      )}
      {style === "stall" && (
        <>
          <div className="shop">
            <div className="sign">
              <div className="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" aria-hidden><path d={SIGNS[shop.kind] ?? SIGNS.general} /></svg></div>
              {name}
            </div>
            {services.length > 0 && (
              <ul className="menu">
                {services.map((s, i) => <li key={i}><span className="no" aria-hidden>{i + 1}</span><span><b>{s.name}</b><small>{s.duration_min} min</small></span><i>{price(s)}</i></li>)}
                {left > 0 && <li><span /><span>and {left} more in the chat</span></li>}
              </ul>
            )}
            <div className="gap" aria-hidden><svg viewBox="0 0 300 60"><g transform="translate(20 1)">{things}</g><g transform="translate(150 1)">{CUP}</g></svg></div>
            <div className="steel" aria-hidden />
            <div className="front">{buttons}</div>
          </div>
          <div className="ground">{about}{foot}</div>
        </>
      )}
    </div>
  );
}
