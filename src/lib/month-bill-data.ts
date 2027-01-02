// Reads everything the "To invoice" tab needs. A read that fails stops the page: a missed invoice here would mean billing someone twice.
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, midnight, type Workspace } from "@/lib/hub";
import { money } from "@/lib/money";
import { addMonth, billsFor, monthRef, type Bill } from "./month-bill";

async function all<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let at = 0; ; at += 1000) {
    const { data, error } = await build(at, at + 999);
    if (error) throw new Error("The month didn't load");
    out.push(...((data ?? []) as T[]));
    if ((data?.length ?? 0) < 1000) return out;
  }
}

export type MonthRow = Bill & { name: string; warn: string[]; billed: { id: string; number: string } | null; since: number };
export type Month = { rows: MonthRow[]; nobody: number; auto: boolean; sends: boolean };

export async function loadMonth(db: SupabaseClient, w: Workspace, month: string, words: { session: string; sessions: string }): Promise<Month> {
  const first = `${month}-01`, from = midnight(first, w.timezone).toISOString(), to = midnight(`${addMonth(month, 1)}-01`, w.timezone).toISOString();
  type B = { id: string; parent_contact_id: string | null; student_contact_id: string | null; student_name: string; start_at: string; status: string; created_at: string; service: { name: string; price_cents: number; is_trial: boolean } | null };
  type I = { id: string; number: string; contact_id: string | null; reference: string; status: string; total_cents: number; created_at: string };
  const [ws, bookings, people, invoices, credits, auto] = await Promise.all([
    db.from("workspaces").select("settings").eq("id", w.id).single(),
    all<B>((a, b) => db.from("bookings").select("id,parent_contact_id,student_contact_id,student_name,start_at,status,created_at,service:services(name,price_cents,is_trial)").eq("workspace_id", w.id)
      .in("status", ["confirmed", "attended", "no_show"]).gte("start_at", from).lt("start_at", to).order("start_at").order("id").range(a, b)),
    all<{ id: string; name: string; parent_id: string | null }>((a, b) => db.from("contacts").select("id,name,parent_id").eq("workspace_id", w.id).order("id").range(a, b)),
    // this month's bills whenever they were made, and everything else invoiced around this month
    all<I>((a, b) => db.from("invoices").select("id,number,contact_id,reference,status,total_cents,created_at").eq("workspace_id", w.id).neq("status", "void")
      .or(`reference.eq."${monthRef(month)}",and(issued_on.gte.${addDays(first, -7)},issued_on.lt.${addMonth(month, 1)}-01)`).order("seq").range(a, b)),
    all<{ contact_id: string; sessions_total: number; sessions_used: number; updated_at: string }>((a, b) => db.from("customer_packages").select("contact_id,sessions_total,sessions_used,updated_at").eq("workspace_id", w.id).order("id").range(a, b)),
    all<{ booking_id: string; invoice: { status: string } | null }>((a, b) => db.from("booking_invoices").select("booking_id,invoice:invoices(status)").eq("workspace_id", w.id).order("booking_id").range(a, b)),
  ]);
  if (ws.error) throw new Error("The month didn't load");
  const set = (ws.data.settings as { invoice?: { auto_booking?: boolean; auto_send?: boolean } } | null)?.invoice ?? {};
  const byId = new Map(people.map((p) => [p.id, p])), own = new Set(auto.filter((x) => x.invoice?.status !== "void").map((x) => x.booking_id)); // these lessons already have an invoice each
  const payer = (id: string | null) => { const p = id ? byId.get(id) : undefined; return p ? (p.parent_id && byId.has(p.parent_id) ? p.parent_id : p.id) : null; };
  let nobody = 0;
  const list = bookings.flatMap((b) => {
    if (!b.service || b.service.is_trial || own.has(b.id)) return [];
    const contact = payer(b.parent_contact_id) ?? payer(b.student_contact_id);
    if (!contact) { nobody++; return []; }
    return [{ id: b.id, contact, student: b.student_name, service: b.service.name, cents: Number(b.service.price_cents) || 0, start: b.start_at, status: b.status, made: b.created_at }];
  });
  const lessons = (n: number) => `${n} ${n === 1 ? words.session : words.sessions}`;
  const rows = billsFor(list, month, w.timezone).map((bill): MonthRow => {
    const mine = invoices.filter((i) => payer(i.contact_id) === bill.contact), billed = mine.find((i) => i.reference === monthRef(month)) ?? null;
    const others = mine.filter((i) => !i.reference.startsWith("Monthly invoice: ")), packs = credits.filter((c) => payer(c.contact_id) === bill.contact);
    const left = packs.reduce((s, c) => s + c.sessions_total - c.sessions_used, 0);
    return {
      ...bill, name: byId.get(bill.contact)!.name, billed: billed && { id: billed.id, number: billed.number },
      since: billed ? list.filter((b) => b.contact === bill.contact && b.made > billed.created_at).length : 0,
      warn: [
        left > 0 ? `Has ${lessons(left)} left on a prepaid package.` : packs.some((c) => c.sessions_used > 0 && c.updated_at >= from) ? "Used up a prepaid package during or after this month." : "",
        others.length ? `Already has ${others.slice(0, 3).map((i) => `${i.number} (${money(Number(i.total_cents))})`).join(", ")}${others.length > 3 ? ` and ${others.length - 3} more` : ""} from around this month.` : "",
        bill.unpriced.length ? `No price set for ${bill.unpriced.join(", ")}.` : "",
      ].filter(Boolean),
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
  return { rows, nobody, auto: !!set.auto_booking, sends: !!set.auto_send };
}
