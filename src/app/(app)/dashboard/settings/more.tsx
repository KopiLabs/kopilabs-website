// The Business, Booking rules, FAQ and Privacy sections. All of these are settings the database and bot already understand.
import { deleteFaq, saveBusiness, saveFaq, savePrivacy, saveRules } from "../settings-actions";

export type Biz = {
  name: string; address: string | null; phone: string | null; hours: string | null; slug: string; labels: Record<string, string> | null;
  settings: { cancel_cutoff_hours?: number; buffer_between_bookings_min?: number; reminders_hours?: number[] } | null;
  pdpa_contact_name: string; pdpa_contact_email: string;
};
export type Faq = { id: string; title: string; keywords: string[] | null; answer: string };
const OwnerOnly = () => <p className="note">Only the owner can change these.</p>;
// the usual choices, plus whatever is saved now so it is never silently changed
const choices = (usual: number[], now: number) => [...new Set([...usual, now])].sort((a, b) => a - b);
const hrs = (h: number) => (h === 0 ? "Off" : h % 24 === 0 ? `${h / 24} day${h === 24 ? "" : "s"} before` : `${h} hour${h === 1 ? "" : "s"} before`);

export function Business({ biz, owner, clients }: { biz: Biz; owner: boolean; clients: string }) {
  const l = biz.labels ?? {};
  const word = (name: string, key: string, label: string, hint: string) => (
    <label className="fl">{label}<input className="input" name={name} maxLength={30} defaultValue={l[key] ?? ""} placeholder={hint} /></label>
  );
  return (
    <>
      <h2>Business</h2>
      <p className="lead">{clients} see this when they book, on your booking page and in the bot.</p>
      {!owner && <OwnerOnly />}
      <form action={saveBusiness} className="sform wide">
        <fieldset disabled={!owner} className="sgroup">
          <h3>About</h3>
          <label className="fl">Business name<input className="input" name="name" minLength={2} maxLength={80} required defaultValue={biz.name} /></label>
          <label className="fl">Address<input className="input" name="address" maxLength={200} defaultValue={biz.address ?? ""} /></label>
          <div className="two">
            <label className="fl">Phone<input className="input" name="phone" maxLength={20} inputMode="tel" defaultValue={biz.phone ?? ""} /></label>
            <label className="fl">Opening hours<input className="input" name="hours" maxLength={200} defaultValue={biz.hours ?? ""} placeholder="Mon to Sat, 10am to 8pm" /></label>
          </div>
          <label className="fl">Booking page link
            <span className="prefix"><span>/</span><input className="input" name="slug" minLength={3} maxLength={40} required pattern="[a-z0-9][a-z0-9\-]*[a-z0-9]" defaultValue={biz.slug} /></span>
            <span className="note">Small letters, numbers and dashes. If you change it, old links and QR codes stop working. <a href={`/${biz.slug}`} target="_blank" rel="noreferrer">Open your page</a></span>
          </label>
          <h3>Your words</h3>
          <p className="note">What you call people and bookings. Leave one empty to use the normal word.</p>
          <div className="two">{word("w_provider", "provider", "One staff member is a", "Tutor")}{word("w_providers", "providers", "Many are", "Tutors")}</div>
          <div className="two">{word("w_client", "contact", "One person attending is a", "Student")}{word("w_clients", "clients", "Many are", "Students")}</div>
          <div className="two">{word("w_booking", "booking", "One booking is a", "Lesson")}{word("w_sessions", "sessions", "Many are", "Lessons")}</div>
          {word("w_guardian", "guardian", "Who books for them (leave empty if people book for themselves)", "Parent")}
        </fieldset>
        {owner && <div className="acts"><button className="btn primary" type="submit">Save</button></div>}
      </form>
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
      <h2>Booking rules</h2>
      <p className="lead">Your booking page and bot follow these.</p>
      {!owner && <OwnerOnly />}
      <form action={saveRules} className="sform">
        <fieldset disabled={!owner} className="sgroup">
          <label className="fl">Customers can cancel or move a booking until
            {pick("cutoff", cutoff, [0, 2, 6, 12, 24, 48, 72], (n) => (n === 0 ? "the start time" : hrs(n)))}
            <span className="note">Your team can still change it after that.</span>
          </label>
          <label className="fl">First reminder{pick("remind1", r1, [0, 12, 24, 48, 72], hrs)}</label>
          <label className="fl">Second reminder{pick("remind2", r2, [0, 1, 2, 3, 6], hrs)}</label>
          <label className="fl">Break after each booking
            {pick("gap", gap, [0, 5, 10, 15, 30, 45, 60], (n) => (n === 0 ? "No break" : `${n} minutes`))}
            <span className="note">{sessions} can&apos;t be booked inside the break.</span>
          </label>
        </fieldset>
        {owner && <div className="acts"><button className="btn primary" type="submit">Save</button></div>}
      </form>
    </>
  );
}

export function Faqs({ faqs, edit }: { faqs: Faq[]; edit?: string }) {
  const form = (f?: Faq) => (
    <form action={saveFaq} className="sform faqform" key={f?.id ?? "new"}>
      {f && <input type="hidden" name="id" value={f.id} />}
      <label className="fl">Question<input className="input" name="title" required maxLength={120} defaultValue={f?.title} placeholder="Where do I park?" /></label>
      <label className="fl">Answer<textarea className="input" name="answer" required rows={3} maxLength={1000} defaultValue={f?.answer} /></label>
      <label className="fl">Words that should find it<input className="input" name="keywords" maxLength={300} defaultValue={f?.keywords?.join(", ")} placeholder="parking, carpark, drive" /><span className="note">Separate with commas.</span></label>
      <div className="acts"><button className="btn primary" type="submit">{f ? "Save" : "Add question"}</button>{f && <a className="btn" href="/dashboard/settings?s=bot">Cancel</a>}</div>
    </form>
  );
  return (
    <div className="faqs">
      <h3>Common questions</h3>
      <p className="note">The bot answers these for you.</p>
      {faqs.map((f) => (edit === f.id ? form(f) : (
        <div className="sitem" key={f.id}>
          <div><b>{f.title}</b><p>{f.answer}</p></div>
          <div className="acts">
            <a className="btn" href={`/dashboard/settings?s=bot&edit=${f.id}`} aria-label={`Edit ${f.title}`}>Edit</a>
            <details className="confirm"><summary className="btn danger">Delete</summary>
              <div className="confirm-box"><p><b>Delete this question?</b></p><form action={deleteFaq}><input type="hidden" name="id" value={f.id} /><button className="btn sm danger" type="submit">Yes, delete</button></form></div>
            </details>
          </div>
        </div>
      )))}
      {!faqs.some((f) => f.id === edit) && (
        <details className="sdet" open={edit === "new" || faqs.length === 0}><summary>Add a question</summary>{form()}</details>
      )}
    </div>
  );
}

export function Privacy({ biz, owner, clients }: { biz: Biz; owner: boolean; clients: string }) {
  return (
    <>
      <h2>Privacy and data</h2>
      <p className="lead">Who people contact about their personal data, and a copy of what you hold.</p>
      {!owner && <OwnerOnly />}
      <form action={savePrivacy} className="sform">
        <fieldset disabled={!owner} className="sgroup">
          <label className="fl">Privacy contact name<input className="input" name="contact_name" maxLength={80} defaultValue={biz.pdpa_contact_name} /></label>
          <label className="fl">Privacy contact email<input className="input" name="contact_email" type="email" maxLength={120} defaultValue={biz.pdpa_contact_email} /></label>
        </fieldset>
        {owner && <div className="acts"><button className="btn primary" type="submit">Save</button></div>}
      </form>
      <div className="sfoot">
        <p>Download your {clients.toLowerCase()} list as a spreadsheet. It holds personal data, so keep it somewhere safe.</p>
        <a className="btn" href="/dashboard/customers/export" download>Download CSV</a>
      </div>
    </>
  );
}
