"use client";
// A new booking, one question at a time: each answer opens the next question and folds into one line that can be changed.
// The database checks everything again when it is booked.
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { REPEATS } from "@/lib/calendar";
import { freeDays, staffBook, type FreeDay } from "../booking-actions";
import WhoFields, { type Saved } from "./WhoFields";

type Offer = { id: string; name: string; min: number; trial: boolean; by: { id: string; name: string }[] };
type Step = "service" | "provider" | "day" | "time" | "who";
const ORDER: Step[] = ["service", "provider", "day", "time", "who"];

export function NewBooking({ offers, tutor, problems, people, who, guardian, client, session }: {
  offers: Offer[]; tutor: boolean; problems: Record<string, string>;
  people: Saved[]; who?: string; guardian: string | null; client: string; session: string;
}) {
  const open = offers.filter((o) => o.by.length), nobody = offers.filter((o) => !o.by.length);
  // one possible answer: it is already answered
  const only = (o?: Offer, want?: string) => (o?.by.find((p) => p.id === want) ?? (o?.by.length === 1 ? o.by[0] : undefined))?.id ?? "";
  const first = open.length === 1 ? open[0] : undefined;
  const [service, setService] = useState(first?.id ?? "");
  const [provider, setProvider] = useState(only(first));
  const [day, setDay] = useState("");
  const [at, setAt] = useState("");
  const [weeks, setWeeks] = useState(1);
  const [editing, setEditing] = useState<Step | null>(null);
  const [days, setDays] = useState<FreeDay[] | null | undefined>(); // undefined = loading, null = didn't load
  const [result, book, booking] = useActionState(staffBook, null);
  const box = useRef<HTMLDivElement>(null), asked = useRef(0), touched = useRef(false);

  const offer = open.find((o) => o.id === service), person = offer?.by.find((p) => p.id === provider);
  const onDay = days?.find((d) => d.day === day), slot = onDay?.times.find((t) => t.at === at);
  const step: Step = editing ?? (!offer ? "service" : !person ? "provider" : !onDay ? "day" : !slot ? "time" : "who");

  const load = async (s: string, p: string) => {
    const n = ++asked.current; // an answer to an older question is ignored
    setDays(undefined); setDay(""); setAt("");
    if (!s || !p) return;
    const got = await freeDays(s, p).catch(() => null);
    if (n === asked.current) setDays(got);
  };
  // on opening, and again when the chosen time turned out to be taken
  useEffect(() => { if (!result || result.problem === "unavailable") load(service, provider); }, [result]); // eslint-disable-line react-hooks/exhaustive-deps
  // the answered button is gone, so the keyboard moves on to the next question
  useEffect(() => {
    if (!touched.current) return;
    const next = box.current?.querySelector<HTMLElement>(step === "who" ? "input[name=name]" : ".nbq h3");
    next?.focus({ preventScroll: true });
    next?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [step]);

  const answer = (f: () => void) => { touched.current = true; setEditing(null); f(); };
  const pickService = (o: Offer) => answer(() => { if (o.id === service) return; const p = only(o, provider); setService(o.id); setProvider(p); if (o.trial) setWeeks(1); load(o.id, p); });
  const pickProvider = (p: string) => answer(() => { if (p !== provider) { setProvider(p); load(service, p); } });
  const pickDay = (d: string) => answer(() => { if (d !== day) { setDay(d); setAt(""); } });

  if (!open.length) return <p className="note">{tutor ? "You have no services yet. Ask the owner to add yours in Settings." : <>Nobody does any of your services yet. Choose who does what in <a href="/dashboard/settings?s=team">Settings</a>.</>}</p>;

  const said: Record<Step, [string, string | undefined, boolean]> = {
    service: ["What for?", offer && `${offer.name} (${offer.min} min)`, open.length > 1],
    provider: ["With who?", person?.name, !!offer && offer.by.length > 1],
    day: ["Which day?", onDay?.label, true],
    time: ["What time?", slot?.label, true],
    who: ["Who is it for?", undefined, false],
  };
  const lists: Record<Step, ReactNode> = {
    service: <>
      <div className="nbrows">{open.map((o) => <button type="button" key={o.id} aria-pressed={o.id === service} onClick={() => pickService(o)}><span>{o.name}</span><i>{o.min} min</i></button>)}</div>
      {!tutor && nobody.length > 0 && <p className="note">Not shown because nobody does {nobody.length === 1 ? "it" : "them"} yet: {nobody.map((o) => o.name).join(", ")}. Change this in <a href="/dashboard/settings?s=team">Settings</a>.</p>}
    </>,
    provider: <div className="nbrows">{offer?.by.map((p) => <button type="button" key={p.id} aria-pressed={p.id === provider} onClick={() => pickProvider(p.id)}><span>{p.name}</span></button>)}</div>,
    day: days === undefined ? <p className="note" role="status">Finding free days…</p>
      : days === null ? <p className="note" role="alert">Free times didn&apos;t load. <button type="button" className="nbedit" onClick={() => load(service, provider)}>Try again</button></p>
      : !days.length ? <p className="note" role="status">No free times in the next 3 weeks. {tutor ? "Check your working hours and days off." : <>Check {person?.name}&apos;s working hours in <a href="/dashboard/settings?s=hours">Settings</a>, or change an answer above.</>}</p>
      : <div className="nbgrid">{days.map((d) => <button type="button" key={d.day} aria-pressed={d.day === day} onClick={() => pickDay(d.day)}>{d.label}</button>)}</div>,
    time: <div className="nbgrid">{onDay?.times.map((t) => <button type="button" key={t.at} aria-pressed={t.at === at} onClick={() => answer(() => setAt(t.at))}>{t.label}</button>)}</div>,
    who: null,
  };

  const problem = result && !booking ? problems[result.problem] ?? problems.failed : "";
  return (
    <div className="nb" ref={box}>
      {problem && result!.problem === "unavailable" && !slot && <p className="alert-bar" role="alert">{problem}</p>}
      {ORDER.slice(0, ORDER.indexOf(step)).filter((x) => !(x === "provider" && tutor)).map((x) => (
        <div className="nbdone" key={x}><span>{said[x][0]}</span><b>{said[x][1]}</b>
          {said[x][2] && <button type="button" className="nbedit" aria-label={`Change: ${said[x][0]}`} onClick={() => { touched.current = true; setEditing(x); }}>Change</button>}
        </div>
      ))}
      {step !== "who" && <section className="nbq" key={step}><h3 tabIndex={-1}>{said[step][0]}</h3>{lists[step]}</section>}
      {/* kept while another answer is being changed, so what was typed isn't lost */}
      <form action={book} className="nbq" hidden={step !== "who"}>
        <input type="hidden" name="service" value={service} /><input type="hidden" name="provider" value={provider} /><input type="hidden" name="when" value={at} /><input type="hidden" name="repeat" value={weeks} />
        <h3>{said.who[0]}</h3>
        <WhoFields people={people} start={who} guardian={guardian} client={client}>
          {offer && !offer.trial && (
            <div className="fl"><span id="nb-rep">Repeat every week?</span>
              <div className="nbgrid four" role="group" aria-labelledby="nb-rep">{[1, ...REPEATS].map((n) => <button type="button" key={n} aria-pressed={weeks === n} onClick={() => setWeeks(n)}>{n === 1 ? "No" : `${n} weeks`}</button>)}</div>
              {weeks > 1 && <span className="note">Weeks that aren&apos;t free are left out, and we tell you which. Each {session} sends its own message.</span>}
            </div>
          )}
          <p className="note">If this {client.toLowerCase()} is already on the bot, they get a message. If not, your team is told and nobody can message them.</p>
          {problem && result!.problem !== "unavailable" && <p className="alert-bar" role="alert">{problem}</p>}
          <button className="btn primary" type="submit" disabled={booking}>{booking ? "Booking…" : "Book it"}</button>
        </WhoFields>
      </form>
    </div>
  );
}
