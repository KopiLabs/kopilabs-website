"use client";
// Everything about an open lesson that can be changed, in the side panel: service, person, day, time, length and how many people it holds. Also what a drop on the
// calendar opens (`asking`), with the time it landed on filled in. Nothing changes until it is saved. The choices are kept here, so what is
// on screen is always what gets sent; the address only follows along to show the dashed box on the calendar.
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { PLACES } from "@/lib/calendar";
import { saveLesson, timesFor, type Start } from "../booking-actions";
import { BusyLink, Submit } from "../../Busy";

export type Slot = Start & { dayLabel: string };
export type Offer = { id: string; name: string; min: number; holds: number; by: { id: string; name: string }[] };
const LENGTHS = [15, 30, 45, 60, 75, 90, 105, 120, 150, 180, 240], SIZES = [...PLACES, 12, 15, 20, 25, 30, 40, 50];

export function LessonForm({ ids, now, start, asking, times, offers, words, names, canSet, here, back, keep }: {
  ids: string[]; now: Slot & { service: string; provider: string; len: number; places: number }; start: Slot; asking: boolean; times: Slot[] | null; offers: Offer[];
  words: { session: string; provider: string; client: string }; names: string[]; canSet: boolean; here: string; back: string; keep: string;
}) {
  const router = useRouter();
  const first = useRef<HTMLSelectElement>(null), asked = useRef(0);
  const [service, setService] = useState(now.service);
  const [provider, setProvider] = useState(now.provider); // "" = still to pick, this person doesn't do the chosen service
  const [len, setLen] = useState(now.len);
  const [places, setPlaces] = useState(now.places);
  const [other, setOther] = useState<Slot[] | null | undefined>(); // free times for other choices; undefined = the ones given
  const [loading, setLoading] = useState(false);
  const same = (a: string, b: string) => Date.parse(a) === Date.parse(b);
  // a lesson that stays with the same person can always stay where it is
  const listFor = (free: Slot[] | null | undefined, p: string) => [...(free ?? []).filter((t) => p !== now.provider || !same(t.at, now.at)), ...(p === now.provider ? [now] : [])].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const free = other === undefined ? times : other, list = listFor(free, provider);
  const [day, setDay] = useState(start.day);
  const [at, setAt] = useState(list.find((t) => same(t.at, start.at))?.at ?? ""); // "" = still to pick, that time isn't free
  const [want, setWant] = useState(start); // the time that was asked for last, to stay close to it and to name it when it isn't free

  const offer = offers.find((o) => o.id === service), usual = offer?.min ?? now.len, who = offer?.by.find((p) => p.id === provider)?.name;
  const days = [...new Map([want, ...list].map((t) => [t.day, t.dayLabel])).entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const onDay = list.filter((t) => t.day === day);
  const moved = !!at && !same(at, now.at), person = provider !== now.provider;
  const changed = moved || person || service !== now.service || len !== now.len || places !== now.places;
  const touched = changed || asking || !at;

  const pick = (t: Slot | undefined, p = provider) => {
    setAt(t?.at ?? "");
    if (t) setWant(t);
    router.replace(t && p === now.provider && !same(t.at, now.at) ? `${here}&to=${encodeURIComponent(t.at)}` : here, { scroll: false });
  };
  const pickDay = (d: string) => {
    setDay(d);
    pick(list.filter((t) => t.day === d).sort((a, b) => Math.abs(a.min - want.min) - Math.abs(b.min - want.min))[0]); // the same time that day, or the nearest to it
  };
  // another service, person, length or number of people has other free times
  const load = async (s: string, p: string, minutes: number, holds: number) => {
    const n = ++asked.current; // an answer to an older question is ignored
    if (!p) { setLoading(false); setOther([]); setAt(""); return; }
    let got: Slot[] | null | undefined;
    if (s !== now.service || p !== now.provider || minutes !== now.len || holds !== now.places) {
      setLoading(true);
      got = await timesFor(ids, now.at, { service: s, provider: p, minutes, places: holds }).catch(() => null);
      if (n !== asked.current) return;
    }
    setLoading(false); setOther(got);
    const t = listFor(got === undefined ? times : got, p).find((x) => same(x.at, want.at));
    setDay(want.day); pick(t, p);
  };
  const pickService = (id: string) => {
    const o = offers.find((x) => x.id === id)!, p = o.by.some((x) => x.id === provider) ? provider : o.by.length === 1 ? o.by[0].id : "";
    const minutes = id === now.service ? now.len : o.min, holds = id === now.service ? now.places : Math.max(o.holds, ids.length);
    setService(id); setLen(minutes); setPlaces(holds); setProvider(p); load(id, p, minutes, holds);
  };
  const reset = () => {
    asked.current++; setLoading(false); setOther(undefined); setService(now.service); setProvider(now.provider); setLen(now.len); setPlaces(now.places); setDay(now.day); setAt(now.at); setWant(now);
    router.replace(here, { scroll: false });
    first.current?.focus(); // this button goes away
  };

  const hint = loading ? "Finding free times…"
    : !provider ? `Choose who does ${offer?.name}.`
    : !free && !at ? "Free times didn't load. Try again, or refresh the page."
    : !list.length ? `${who} has no free times for this in the next 5 weeks. ${canSet ? "Check their working hours in Settings." : "The owner or an admin can check their working hours."}`
    : !at ? `${who} isn't free for that on ${want.dayLabel} at ${want.label}. ${onDay.length ? "Choose another time." : "Choose another day."}`
    : moved || person ? `${ids.length > 1 ? `${ids.length === 2 ? "Both" : `All ${ids.length}`} people move together: ${names.join(", ")}. ` : ""}Your team will be told, and the ${words.client} if they're on the bot.`
    : changed ? "Nobody is messaged about this change. Tell them yourself if it matters to them."
    : !free ? "Free times didn't load. Refresh the page to change the day or time."
    : list.length > 1 ? "Only free times are listed." : "There are no other free times in the next 5 weeks.";
  const nowOffer = offers.find((o) => o.id === now.service);

  return (
    <section className="dc moveask" aria-labelledby="move-h">
      <h3 id="move-h">{!asking ? `Change this ${words.session}` : at ? `Move this ${words.session}?` : "Pick another time"}</h3>
      {touched && <dl><dt>Now</dt><dd>{now.dayLabel} · {now.label} · {now.len} min · {now.places === 1 ? "one-to-one" : `up to ${now.places} people`}<br />{nowOffer?.name}, {nowOffer?.by.find((p) => p.id === now.provider)?.name}</dd></dl>}
      <form action={saveLesson}>
        <input type="hidden" name="ids" value={ids.join(",")} /><input type="hidden" name="when" value={at} /><input type="hidden" name="back" value={back} />
        <input type="hidden" name="was" value={[Date.parse(now.at), now.len, now.service, now.provider, now.places].join("|")} />
        <input type="hidden" name="service" value={service} /><input type="hidden" name="provider" value={provider} /><input type="hidden" name="minutes" value={len} /><input type="hidden" name="places" value={places} />
        <div className="two">
          <label className="fl">Day
            <select className="input" ref={first} value={day} disabled={loading || !provider} aria-describedby="move-n" onChange={(e) => pickDay(e.target.value)}>
              {days.map(([d, label]) => <option key={d} value={d}>{label}</option>)}
            </select>
          </label>
          <label className="fl">Time
            <select className="input" value={at} disabled={loading || !onDay.length} aria-describedby="move-n" onChange={(e) => pick(onDay.find((t) => t.at === e.target.value))}>
              {!at && <option value="">{loading ? "…" : onDay.length ? "Choose" : "None free"}</option>}
              {onDay.map((t) => <option key={t.at} value={t.at}>{t.label}</option>)}
            </select>
          </label>
        </div>
        <label className="fl">Service
          <select className="input" value={service} onChange={(e) => pickService(e.target.value)}>
            {offers.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
        <label className="fl">{words.provider}
          <select className="input" value={provider} onChange={(e) => { setProvider(e.target.value); load(service, e.target.value, len, places); }}>
            {!provider && <option value="">Choose</option>}
            {offer?.by.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <div className="two">
          <label className="fl">Length
            <select className="input" value={len} onChange={(e) => { const n = Number(e.target.value); setLen(n); load(service, provider, n, places); }}>
              {[...new Set([...LENGTHS, usual, now.len])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n} min{n === usual ? " (usual)" : ""}</option>)}
            </select>
          </label>
          <label className="fl">How many people?
            <select className="input" value={places} onChange={(e) => { const n = Number(e.target.value); setPlaces(n); load(service, provider, len, n); }}>
              {[...new Set([...SIZES, offer?.holds ?? 1, now.places, places])].filter((n) => n >= ids.length).sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n === 1 ? "1 (one-to-one)" : `Up to ${n}`}{n === offer?.holds && n > 1 ? " (usual)" : ""}</option>)}
            </select>
          </label>
        </div>
        <p className="note" id="move-n" role="status">{loading && <i className="kopi" />} {hint}</p>
        {touched && (
          <div className="acts">
            <Submit className="btn primary" disabled={!changed || !at || !provider || loading}>{asking && moved && !person && service === now.service && len === now.len && places === now.places ? "Move it" : "Save changes"}</Submit>
            {asking ? <BusyLink className="btn" href={keep} scroll={false} prefetch={false}>Keep the old time</BusyLink> : <button className="btn" type="button" onClick={reset}>Undo</button>}
          </div>
        )}
      </form>
    </section>
  );
}
