"use server";
// Bulk import from a spreadsheet. Owner and admin only. The same function makes the preview and does the import, so what is shown is
// what gets saved. It only ever adds, never overwrites: an exact copy of someone on file is skipped, and anyone who only looks like
// someone on file (same number, email or name) is added only if the person importing says so.
// Nobody is marked as agreeing to marketing, and nothing is sent to anyone.
import { supabaseServer } from "@/lib/supabase";
import { getHub, ymdIn } from "@/lib/hub";

export type ImportRow = { name: string; phone: string; email: string; child: string; tags: string };
export type Person = { name: string; phone: string; email: string; children: string[] };
export type Maybe = { line: number; why: string; yours: Person; theirs: Person; newChildren: string[] };
export type Choice = "skip" | "add" | "kids"; // kids: same person, add only the new names to their record
export type ImportResult = {
  error?: string; ready: number; children: number; skipped: { line: number; who: string; why: string }[]; maybes: Maybe[]; done?: boolean; tag?: string;
};
const MAX = 500;
const phoneKey = (p: string) => { const d = p.replace(/\D/g, ""); return d.length === 10 && d.startsWith("65") ? d.slice(2) : d; }; // same rule as the database

const low = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

export async function importCustomers(rows: ImportRow[], save: boolean, choices: Record<number, Choice> = {}): Promise<ImportResult> {
  const none = (error: string): ImportResult => ({ error, ready: 0, children: 0, skipped: [], maybes: [] });
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) return none("Only the owner or an admin can import.");
  if (!Array.isArray(rows) || rows.length === 0) return none("There are no rows to import.");
  if (rows.length > MAX) return none(`Import up to ${MAX} rows at a time. Split the file and do it in parts.`);
  const supabase = await supabaseServer();
  const w = hub.workspace.id;

  type Found = { id: string; kind: string; name: string; phone: string | null; email: string | null; phone_key: string | null; parent_id: string | null };
  const onFile: Found[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("contacts").select("id,kind,name,phone,email,phone_key,parent_id").eq("workspace_id", w).order("id").range(from, from + 999);
    if (error) return none("Couldn't check for duplicates. Try again.");
    onFile.push(...(data as Found[]));
    if (data.length < 1000) break;
  }
  const childrenOf = new Map<string, string[]>();
  for (const c of onFile) if (c.kind === "student" && c.parent_id) childrenOf.set(c.parent_id, [...(childrenOf.get(c.parent_id) ?? []), c.name]);
  const byPhone = new Map<string, Found>(), byEmail = new Map<string, Found>(), byName = new Map<string, Found>();
  for (const c of onFile.filter((x) => x.kind === "parent")) {
    if (c.phone_key) byPhone.set(c.phone_key, c);
    if (c.email) byEmail.set(low(c.email), c);
    byName.set(low(c.name), c);
  }

  const tag = `imported ${ymdIn(hub.workspace.timezone, new Date())}`; // so a bad import is easy to find
  const skipped: ImportResult["skipped"] = [];
  type New = Person & { line: number; tags: string[] };
  const people = new Map<string, New>();
  rows.forEach((r, i) => {
    const s = (x: unknown) => String(x ?? "").trim();
    const name = s(r?.name), phone = s(r?.phone), email = s(r?.email), child = s(r?.child), line = i + 2; // line 1 is the headings
    const skip = (why: string) => skipped.push({ line, who: name || phone || "(empty)", why });
    if (!name) return skip("No name");
    if (name.length > 80 || child.length > 80) return skip("Name is too long");
    const pk = phoneKey(phone);
    if (phone && (!/^[0-9 +().-]{6,20}$/.test(phone) || pk.length < 8 || pk.length > 15)) return skip("Phone number looks wrong");
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return skip("Email looks wrong");
    const key = pk || `name:${low(name)}`;
    const person = people.get(key);
    if (person) { // same number twice in the file: one customer, extra names are their children
      if (child && !person.children.some((c) => low(c) === low(child))) person.children.push(child);
      else skip(low(person.name) === low(name) ? "Repeated in the file" : `Same number as row ${person.line}`);
      return;
    }
    const tags = [...new Set(s(r?.tags).split(/[,;]/).map((t) => t.trim().slice(0, 24)).filter(Boolean))].slice(0, 9);
    people.set(key, { line, name, phone, email, tags: [...tags, tag], children: child ? [child] : [] });
  });

  const maybes: Maybe[] = [];
  const add: New[] = [], kidsFor: { parent_id: string; name: string }[] = [];
  for (const p of people.values()) {
    const pk = phoneKey(p.phone);
    const phoneHit = pk ? byPhone.get(pk) : undefined, emailHit = p.email ? byEmail.get(low(p.email)) : undefined, nameHit = byName.get(low(p.name));
    const hit = phoneHit ?? emailHit ?? nameHit;
    if (!hit) { add.push(p); continue; }
    const theirs: Person = { name: hit.name, phone: hit.phone ?? "", email: hit.email ?? "", children: childrenOf.get(hit.id) ?? [] };
    const newChildren = p.children.filter((c) => !theirs.children.some((x) => low(x) === low(c)) && low(c) !== low(hit.name));
    // exact: nothing in this row differs from what is on file
    const exact = low(p.name) === low(hit.name) && pk === (hit.phone_key ?? "") && (!p.email || low(p.email) === low(theirs.email)) && !newChildren.length;
    if (exact) { skipped.push({ line: p.line, who: p.name, why: "Already in your customers" }); continue; }
    const same = [phoneHit === hit && "phone number", emailHit === hit && "email", nameHit === hit && "name"].filter(Boolean).join(" and ");
    maybes.push({ line: p.line, why: `Same ${same}`, yours: { name: p.name, phone: p.phone, email: p.email, children: p.children }, theirs, newChildren });
    const choice = choices[p.line];
    if (choice === "add") add.push(p);
    else if (choice === "kids") kidsFor.push(...newChildren.map((name) => ({ parent_id: hit.id, name })));
  }

  const result: ImportResult = { ready: add.length, children: add.reduce((n, p) => n + p.children.length, kidsFor.length), skipped, maybes, tag };
  if (!save || (!add.length && !kidsFor.length)) return result;

  let ids: string[] = [];
  if (add.length) {
    const { data, error } = await supabase.from("contacts")
      .insert(add.map((p) => ({ workspace_id: w, kind: "parent", name: p.name, phone: p.phone, email: p.email, tags: p.tags, channel: "crm", source: "other" })))
      .select("id");
    if (error || data.length !== add.length) return { ...result, error: "Nothing was imported. Try again." };
    ids = data.map((c) => c.id as string); // returned in the order they were sent
  }
  const kids = [...add.flatMap((p, i) => p.children.map((name) => ({ name, parent_id: ids[i] }))), ...kidsFor]
    .map((k) => ({ ...k, workspace_id: w, kind: "student" }));
  if (kids.length) {
    const { error } = await supabase.from("contacts").insert(kids);
    if (error) return { ...result, done: true, children: 0, error: "Customers were added, but the second names weren't." };
  }
  return { ...result, done: true };
}
