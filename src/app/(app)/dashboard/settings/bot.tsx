// Settings → Bot and FAQ: whether the bot is on, how to connect it, and the answers it gives, shown the way people see them.
import { connectBot, deleteFaq, disconnectBot, saveFaq, saveReplies } from "../settings-actions";
import type { Faq } from "./more";
import { Head } from "./head";
import Confirm from "../Confirm";

export type BotRow = { id: string; external_id: string; status: string };

const BASE = "/dashboard/settings?s=bot";
// common questions to start from; the answer is always the business's own
const IDEAS = [
  { title: "How much are the fees?", keywords: "fees, price, cost, how much" },
  { title: "Where are you?", keywords: "where, location, address, mrt" },
  { title: "Is there parking?", keywords: "parking, carpark, drive" },
  { title: "Can I change my booking?", keywords: "reschedule, change, cancel" },
  { title: "Do you offer a trial?", keywords: "trial, try, first time" },
];
// the dashboard draws a sign for each topic, so emojis typed or seeded into a title are left out
const plain = (title: string) => title.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "").trim();
const SIGNS: [RegExp, string][] = [
  [/fee|price|cost|pay|how much/i, "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6.5v11"],
  [/park|drive/i, "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM9.5 17V7h3.5a3 3 0 0 1 0 6H9.5"],
  [/where|location|address|mrt/i, "M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21ZM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z"],
  [/book|change|cancel|resched|time|hour|open|trial/i, "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM3 10h18M8 3v4M16 3v4"],
];
const OTHER = "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01";
const Sign = ({ title }: { title: string }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={SIGNS.find(([words]) => words.test(title))?.[1] ?? OTHER} />
  </svg>
);
const unfinished = (answer: string) => /edit this answer|please ask us/i.test(answer);

const Token = ({ label, button }: { label: string; button: string }) => (
  <form action={connectBot} className="tokenform">
    <label className="fl">{label}<input className="input" name="token" type="password" autoComplete="off" spellCheck={false} maxLength={100} placeholder="Paste the token" required /></label>
    <button className="btn primary" type="submit">{button}</button>
  </form>
);

export function BotAndFaq({ replies, bots, faqs, edit, owner, clients, sessions }: { replies: boolean; bots: BotRow[]; faqs: Faq[]; edit?: string; owner: boolean; clients: string; sessions: string }) {
  const on = bots.some((b) => b.status === "active");
  const state = on ? ["on", "Bot active", `${clients} can book and get reminders in Telegram.`]
    : bots.length ? ["wait", "Activation pending", "The bot is saved. Kopi Labs still needs to activate it."]
    : ["off", "No bot connected", `Connect one so ${clients.toLowerCase()} can book and get reminders in Telegram.`];
  const idea = /^new([0-4])$/.exec(edit ?? "")?.[1];
  const start = idea === undefined ? undefined : IDEAS[Number(idea)];
  const unused = IDEAS.map((x, i) => ({ ...x, i })).filter((x) => !faqs.some((f) => plain(f.title).toLowerCase() === x.title.toLowerCase()));
  const toFix = faqs.filter((f) => unfinished(f.answer)).length;

  const form = (f?: Faq) => (
    <form action={saveFaq} className="sform faqform" key={f?.id ?? edit ?? "new"}>
      {f && <input type="hidden" name="id" value={f.id} />}
      <label className="fl">Question<input className="input" name="title" required maxLength={120} defaultValue={f ? plain(f.title) : start?.title} placeholder="Where do I park?" /></label>
      <label className="fl">Your answer<textarea className="input" name="answer" required rows={3} maxLength={1000} defaultValue={f?.answer} placeholder="Write it the way you would reply to a message" /></label>
      <label className="fl">Words that should find it<input className="input" name="keywords" maxLength={300} defaultValue={f?.keywords?.join(", ") ?? start?.keywords} placeholder="parking, carpark, drive" /><span className="note">If a message has one of these words, the bot sends this answer. Separate with commas.</span></label>
      <div className="acts"><button className="btn primary" type="submit">{f ? "Save" : "Add question"}</button><a className="btn" href={BASE}>Cancel</a></div>
    </form>
  );
  const adding = edit === "new" || !!start;

  return (
    <>
      <Head sign="bot" title="Bot and FAQ" line="Your Telegram bot, and what it says when people ask questions." />

      <div className={`botcard ${state[0]}`}>
        <span className="botico" aria-hidden>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 8V4M8 4h8M5 8h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM9 13v1M15 13v1" /></svg>
        </span>
        <div><b>{state[1]}</b><p>{state[2]}</p>{bots.map((b) => <p className="note" key={b.id}>Bot number {b.external_id}</p>)}</div>
        <span className="botdot">{on ? "On" : bots.length ? "Waiting" : "Off"}</span>
      </div>

      {!owner ? <p className="note">Only the owner can connect or disconnect the bot.</p> : bots.length === 0 ? (
        <>
          <ol className="botsteps">
            <li><b>Open BotFather</b><p>The official Telegram account that makes bots.</p><a className="btn sm" href="https://t.me/BotFather" target="_blank" rel="noreferrer">Open in Telegram</a></li>
            <li><b>Make your bot</b><p>Send <code>/newbot</code>, then give it a name and a username ending in “bot”.</p></li>
            <li><b>Copy the token</b><p>BotFather replies with a long code. Treat it like a password.</p></li>
          </ol>
          <Token label="Bot token" button="Connect bot" />
        </>
      ) : (
        <div className="botmanage">
          <details className="sdet"><summary>Update the token</summary><Token label="New token for the same bot" button="Update token" /></details>
          {bots.map((b) => (
            <Confirm key={b.id} trigger={`Disconnect${bots.length > 1 ? ` bot ${b.external_id}` : " the bot"}`} title="Disconnect the bot?">
              <p className="note">Everyone linked to this bot stops getting messages, and has to open the new bot&apos;s link to come back. {sessions} stay as they are.</p>
              <form action={disconnectBot}><input type="hidden" name="id" value={b.id} /><button className="btn danger" type="submit">Yes, disconnect it</button></form>
            </Confirm>
          ))}
        </div>
      )}

      {(on || replies) && (
        <div className="sitem" id="replies">
          <div><b>Reply from the Inbox</b> <span className={`tag${replies ? " teal" : ""}`}>{replies ? "On" : "Off"}</span>
            <p>{replies ? "Your team can reply in the Inbox, and the bot passes it on. Replies only arrive while the bot is running."
              : "Your team can only reply from the Telegram alert, if they get one. Turn this on once Kopi Labs says your bot is running."}</p>
            <p>Turning it on or off takes up to 5 minutes to reach the bot.</p>
            {!owner && <p>Only the owner can change this.</p>}</div>
          {owner && <form action={saveReplies}><input type="hidden" name="on" value={replies ? "0" : "1"} /><button className="btn" type="submit" aria-label={`Turn ${replies ? "off" : "on"} replies from the Inbox`}>{replies ? "Turn off" : "Turn on"}</button></form>}
        </div>
      )}

      <div className="faqs">
        <div className="faqhead">
          <div><h3>Common questions <span className="tag">{faqs.length}</span></h3><p className="note">The bot answers these for you, any time of day.</p></div>
          {!adding && <a className="btn primary" href={`${BASE}&edit=new`}>Add question</a>}
        </div>
        {toFix > 0 && <p className="faqwarn" role="status">{toFix === 1 ? "1 answer is still the starter text." : `${toFix} answers are still the starter text.`} Write your own before {clients.toLowerCase()} see it.</p>}
        {adding && form()}
        {!adding && unused.length > 0 && (
          <div className="ideas"><span className="note">Quick add:</span>{unused.map((x) => <a key={x.i} href={`${BASE}&edit=new${x.i}`}>+ {x.title}</a>)}</div>
        )}
        {faqs.length === 0 && !adding && <p className="none">No questions yet. Pick one above to start.</p>}
        {faqs.map((f) => (edit === f.id ? form(f) : (
          <article className="faqcard" key={f.id}>
            <div className="chat">
              <p className="ask"><Sign title={f.title} />{plain(f.title)}</p>
              <p className="reply">{f.answer}</p>
            </div>
            <footer>
              <span className="words">{unfinished(f.answer) && <span className="tag amber">Needs your answer</span>}{(f.keywords ?? []).map((k) => <span className="tag" key={k}>{k}</span>)}</span>
              <span className="acts">
                <a className="btn sm" href={`${BASE}&edit=${f.id}`} aria-label={`Edit ${plain(f.title)}`}>Edit</a>
                <Confirm trigger="Delete" title="Delete this question?">
                  <p className="note">{plain(f.title)}</p>
                  <form action={deleteFaq}><input type="hidden" name="id" value={f.id} /><button className="btn sm danger" type="submit">Yes, delete</button></form>
                </Confirm>
              </span>
            </footer>
          </article>
        )))}
      </div>
    </>
  );
}
