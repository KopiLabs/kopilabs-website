"use client";
// Who a new booking is for. Picking a saved customer's name fills in the student, phone and email.
// The other questions (and whatever is passed in to go after them) appear once there is a name.
import { useState, type ReactNode } from "react";

export type Saved = { id: string; name: string; phone: string; email: string; students: string[] };

export default function WhoFields({ people, start, guardian, client, children }: { people: Saved[]; start?: string; guardian: string | null; client: string; children?: ReactNode }) {
  const first = people.find((p) => p.id === start);
  const fill = (p?: Saved) => ({ name: p?.name ?? "", student: p?.students.length === 1 ? p.students[0] : "", phone: p?.phone ?? "", email: p?.email ?? "" });
  const [picked, setPicked] = useState(!!first);
  const [f, setF] = useState(() => fill(first));

  // two customers with the same name are told apart by phone or email in the list
  const label = (p: Saved) => (people.filter((x) => x.name === p.name).length > 1 ? `${p.name} (${p.phone || p.email || "no phone"})` : p.name);
  const typed = (text: string) => {
    const match = people.find((p) => label(p) === text);
    if (match) { setF(fill(match)); setPicked(true); return; }
    // the name no longer matches who was picked, so their details must not go with it
    setF(picked ? { ...fill(), name: text } : { ...f, name: text });
    setPicked(false);
  };
  const who = picked ? people.find((p) => p.name === f.name && p.phone === f.phone) : undefined;

  return (
    <>
      <label className="fl">{guardian ? `${guardian}'s name` : `${client}'s name`}
        <input className="input" name="name" maxLength={80} required autoComplete="off" list="saved-people" placeholder={people.length ? "Type to find a saved name" : undefined} value={f.name} onChange={(e) => typed(e.target.value)} />
      </label>
      <datalist id="saved-people">{people.map((p) => <option key={p.id} value={label(p)}>{p.students.join(", ")}</option>)}</datalist>
      {f.name.trim() && <>
      {guardian && (
        <label className="fl">{client}&apos;s name <span className="note">(leave blank if it&apos;s the same person)</span>
          <input className="input" name="student" maxLength={80} autoComplete="off" list="saved-students" value={f.student} onChange={(e) => setF({ ...f, student: e.target.value })} />
          <datalist id="saved-students">{who?.students.map((s) => <option key={s} value={s} />)}</datalist>
        </label>
      )}
      <label className="fl">Phone <span className="note">(so we can find them again)</span><input className="input" name="phone" inputMode="tel" maxLength={20} pattern="(\D*\d){8,15}\D*" title="A phone number with 8 to 15 digits" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
      <label className="fl">Email <span className="note">(optional)</span><input className="input" name="email" type="email" maxLength={120} pattern="[^@\s]+@[^@\s]+\.[^@\s]+" title="An email like name@example.com" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
      {children}
      </>}
    </>
  );
}
