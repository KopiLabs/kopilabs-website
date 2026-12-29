// The Business, Booking rules, FAQ and Privacy sections. All of these are settings the database and bot already understand.
import { saveBusiness, savePage, savePrivacy, saveRules, saveShopfront } from "../settings-actions";
import { Shopfront } from "../../../(public)/[slug]/Shopfront";
import { initials, LINE_MAX, LINK_NAME_MAX, MAX_LINKS, SHOPFRONTS, type Shop, type ShopfrontId } from "@/lib/shopfronts";
import { CopyLink } from "../invoices/[id]/CopyLink";
import { Head } from "./head";
import { Logo } from "./Logo";
import { KeepForm, Submit } from "../../Busy";

export type Biz = {
  name: string; address: string | null; phone: string | null; hours: string | null; slug: string; labels: Record<string, string> | null;
  settings: { cancel_cutoff_hours?: number; buffer_between_bookings_min?: number; reminders_hours?: number[]; whatsapp_number?: string; shopfront?: string; page?: unknown; calendar_look?: unknown } | null;
  branding: unknown;
  pdpa_contact_name: string; pdpa_contact_email: string;
};
export type Faq = { id: string; title: string; keywords: string[] | null; answer: string };
const OwnerOnly = () => <p className="note">Only the owner can change these.</p>;
// the usual choices, plus whatever is saved now so it is never silently changed
const choices = (usual: number[], now: number) => [...new Set([...usual, now])].sort((a, b) => a - b);
const hrs = (h: number) => (h === 0 ? "Off" : h % 24 === 0 ? `${h / 24} day${h === 24 ? "" : "s"} before` : `${h} hour${h === 1 ? "" : "s"} before`);

// link: the public page that sends people to Telegram or WhatsApp; qr: the same page as a picture (it adds ?from=qr)
// shop: what the booking page shows, for the small pictures of each shopfront
export function Business({ biz, owner, clients, link, qr, shop }: { biz: Biz; owner: boolean; clients: string; link: string; qr: string; shop: Shop }) {
  return (
    <>
      <Head sign="business" title="Business" line={<>{clients} see this when they book, on your booking page and in the bot.</>} />
      {!owner && <p className="note">Only the owner can change these. You can change the logo.</p>}
      <KeepForm action={saveBusiness} className="sform wide">
        <fieldset disabled={!owner} className="sgroup">
          <div className="setbox">
          <h3>About</h3>
          <label className="fl">Business name<input className="input" name="name" minLength={2} maxLength={80} required defaultValue={biz.name} /></label>
          <label className="fl">Address<input className="input" name="address" maxLength={200} defaultValue={biz.address ?? ""} /></label>
          <div className="two">
            <label className="fl">Phone<input className="input" name="phone" maxLength={20} inputMode="tel" defaultValue={biz.phone ?? ""} /></label>
            <label className="fl">Opening hours<input className="input" name="hours" maxLength={200} defaultValue={biz.hours ?? ""} placeholder="Mon to Sat, 10am to 8pm" /></label>
          </div>
          <label className="fl">WhatsApp number for bookings (optional)<input className="input" name="whatsapp" maxLength={20} inputMode="tel" defaultValue={biz.settings?.whatsapp_number ?? ""} placeholder="9123 4567" />
            <span className="note">Adds a WhatsApp button to your booking page. Messages go to this number and your team replies. Leave empty for no button.</span>
          </label>
          <label className="fl">End of your booking link
            <span className="prefix"><span>/</span><input className="input" name="slug" minLength={3} maxLength={40} required pattern="[a-z0-9][a-z0-9\-]*[a-z0-9]" defaultValue={biz.slug} /></span>
            <span className="note">Small letters, numbers and dashes. If you change it, old links and QR codes stop working.</span>
          </label>
          </div>
        </fieldset>
        {owner && <div className="acts"><Submit className="btn primary">Save</Submit></div>}
      </KeepForm>
      <section className="setbox booklink" aria-labelledby="booklink">
        <h3 id="booklink">Your booking link</h3>
        <div>
          <p>Share this link or QR code. Customers open it to book on Telegram{biz.settings?.whatsapp_number ? " or WhatsApp" : ", or on WhatsApp if you add a number above"}.</p>
          <CopyLink url={link} label="Your booking link" />
          <div className="acts">
            <a className="btn" href={link} target="_blank" rel="noreferrer">Open the page</a>
            <a className="btn" href={qr} download={`${biz.slug}-booking-qr.png`}>Download QR code</a>
          </div>
        </div>
        <img src={qr} width={148} height={148} alt="QR code for your booking link" />
      </section>
      <Logo url={shop.logo} initials={initials(biz.name)} />
      <KeepForm action={savePage} className="sform wide">
        <fieldset disabled={!owner} className="sgroup">
          <div className="setbox pageform">
            <h3>On your booking page</h3>
            <label className="fl">One line about you (optional)<input className="input" name="line" maxLength={LINE_MAX} defaultValue={shop.page.line} placeholder="Small group Maths and English, P3 to Sec 4" /></label>
            <fieldset className="links">
              <legend>Your links (optional)</legend>
              <p className="note">Your Instagram, a sign-up form, another outlet. Leave the words empty on Instagram, Facebook, TikTok or YouTube for a small icon.</p>
              {Array.from({ length: MAX_LINKS }, (_, i) => (
                <div key={i}>
                  <input className="input" name={`link_name_${i}`} aria-label={`Link ${i + 1}: words on the button`} maxLength={LINK_NAME_MAX} defaultValue={shop.page.links[i]?.name ?? ""} placeholder={i === 0 ? "Words, like Sign up here" : ""} />
                  <input className="input" name={`link_url_${i}`} aria-label={`Link ${i + 1}: web address`} maxLength={300} inputMode="url" autoCapitalize="none" spellCheck={false} pattern="\s*(https?://)?[^\s:@]+\.[^\s]+\s*" title="A web address, like instagram.com/yourname" defaultValue={shop.page.links[i]?.url ?? ""} placeholder={i === 0 ? "instagram.com/yourname" : ""} />
                </div>
              ))}
            </fieldset>
          </div>
        </fieldset>
        {owner && <div className="acts"><Submit className="btn primary">Save</Submit></div>}
      </KeepForm>
      <section className="setbox shoppick" aria-labelledby="shoppick">
        <h3 id="shoppick">How your booking page looks</h3>
        <p className="note">Clean, Bold and Night use your own colour. Change it in <a href="/dashboard/settings?s=theme">Theme</a>.</p>
        <form action={saveShopfront}>
          {(Object.keys(SHOPFRONTS) as ShopfrontId[]).map((id) => {
            const on = shop.shopfront === id;
            return (
              <div key={id} className={`shopcard${on ? " on" : ""}`}>
                <div className="mini" aria-hidden inert><Shopfront shop={{ ...shop, shopfront: id }} demo /></div>
                <b>{SHOPFRONTS[id].name}</b>
                <span className="note">{SHOPFRONTS[id].line}</span>
                {on ? <span className="now">In use</span> : owner && <Submit className="btn" name="shopfront" value={id} aria-label={`Use ${SHOPFRONTS[id].name}`}>Use this</Submit>}
              </div>
            );
          })}
        </form>
      </section>
    </>
  );
}

export function Rules({ biz, owner, sessions }: { biz: Biz; owner: boolean; sessions: string }) {
  const s = biz.settings ?? {};
  const cutoff = s.cancel_cutoff_hours ?? 24, gap = s.buffer_between_bookings_min ?? 0;
  const [r1 = 0, r2 = 0] = s.reminders_hours ?? [24, 2];
  const pick = (name: string, value: number, usual: number[], text: (n: number) => string) => (
    <select className="input" name={name} defaultValue={value}>{choices(usual, value).map((n) => <option key={n} value={n}>{text(n)}</option>)}</select>
  );
  return (
    <>
      <Head sign="rules" title="Booking rules" line="Your booking page and bot follow these." />
      {!owner && <OwnerOnly />}
      <KeepForm action={saveRules} className="sform">
        <fieldset disabled={!owner} className="sgroup">
          <div className="setbox">
          <h3>Changes and breaks</h3>
          <label className="fl">Customers can cancel or move a booking until
            {pick("cutoff", cutoff, [0, 2, 6, 12, 24, 48, 72], (n) => (n === 0 ? "the start time" : hrs(n)))}
            <span className="note">Your team can still change it after that.</span>
          </label>
          <label className="fl">Break after each booking
            {pick("gap", gap, [0, 5, 10, 15, 30, 45, 60], (n) => (n === 0 ? "No break" : `${n} minutes`))}
            <span className="note">{sessions} can&apos;t be booked inside the break.</span>
          </label>
          </div>
          <div className="setbox">
          <h3>Reminders</h3>
          <div className="two">
            <label className="fl">First reminder{pick("remind1", r1, [0, 12, 24, 48, 72], hrs)}</label>
            <label className="fl">Second reminder{pick("remind2", r2, [0, 1, 2, 3, 6], hrs)}</label>
          </div>
          </div>
        </fieldset>
        {owner && <div className="acts"><Submit className="btn primary">Save</Submit></div>}
      </KeepForm>
    </>
  );
}

export function Privacy({ biz, owner, clients }: { biz: Biz; owner: boolean; clients: string }) {
  return (
    <>
      <Head sign="privacy" title="Privacy and data" line="Who people contact about their personal data, and a copy of what you hold." />
      {!owner && <OwnerOnly />}
      <KeepForm action={savePrivacy} className="sform">
        <fieldset disabled={!owner} className="sgroup">
          <div className="setbox">
          <h3>Privacy contact</h3>
          <label className="fl">Privacy contact name<input className="input" name="contact_name" maxLength={80} defaultValue={biz.pdpa_contact_name} /></label>
          <label className="fl">Privacy contact email<input className="input" name="contact_email" type="email" maxLength={120} defaultValue={biz.pdpa_contact_email} /></label>
          </div>
        </fieldset>
        {owner && <div className="acts"><Submit className="btn primary">Save</Submit></div>}
      </KeepForm>
      <div className="sfoot">
        <p>Download your {clients.toLowerCase()} list as a spreadsheet. It holds personal data, so keep it somewhere safe.</p>
        <a className="btn" href="/dashboard/customers/export" download>Download CSV</a>
      </div>
    </>
  );
}
