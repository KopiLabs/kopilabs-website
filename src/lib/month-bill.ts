// Invoices for a month: one invoice per customer for everything booked that month. This file works out the amounts; month-bill-data.ts reads the database.
// No table remembers which month was billed: the invoice's own reference says so, and that is how a second bill for the same month is stopped.

export type BillBooking = { id: string; contact: string; student: string; service: string; cents: number; start: string; status: string };
export type BillLine = { description: string; quantity: number; cents: number };
export type Bill = { contact: string; count: number; students: string[]; lines: BillLine[]; total: number; missed: number; unpriced: string[] };

const MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;
export const isMonth = (m: unknown): m is string => typeof m === "string" && MONTH.test(m);
export const addMonth = (m: string, n: number) => { const d = new Date(`${m}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
export const monthName = (m: string) => new Intl.DateTimeFormat("en-SG", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(`${m}-01T00:00:00Z`));
// Never change these words: invoices already made are found by them.
export const monthRef = (m: string) => `Monthly invoice: ${monthName(m)}`;

// "$240", "240.50", "1,200" in cents; null = not an amount above zero
export function readAmount(s: string): number | null {
  const t = s.replace(/[$,\s]/g, "");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(t)) return null;
  const c = Math.round(Number(t) * 100);
  return c > 0 && c <= 10000000 ? c : null;
}

export function billsFor(bookings: BillBooking[], month: string, tz: string): Bill[] {
  const dayOf = new Intl.DateTimeFormat("en-SG", { timeZone: tz, day: "numeric" }), short = monthName(month).slice(0, 3);
  const people = new Map<string, BillBooking[]>();
  for (const b of bookings) people.set(b.contact, [...(people.get(b.contact) ?? []), b]);
  return [...people].map(([contact, all]) => {
    const list = [...all].sort((a, b) => a.start.localeCompare(b.start));
    const groups = new Map<string, BillBooking[]>();
    for (const b of list) { const k = JSON.stringify([b.student, b.service, b.cents]); groups.set(k, [...(groups.get(k) ?? []), b]); }
    const lines = [...groups.values()].map((g) => {
      const what = `${g[0].service} for ${g[0].student}, ${monthName(month)}`, dated = `${what} (${g.map((b) => dayOf.format(new Date(b.start))).join(", ")} ${short})`;
      return { description: (dated.length <= 200 ? dated : what).slice(0, 200), quantity: g.length, cents: g[0].cents };
    });
    return {
      contact, count: list.length, students: [...new Set(list.map((b) => b.student))], lines,
      total: lines.reduce((s, l) => s + l.quantity * l.cents, 0), missed: list.filter((b) => b.status === "no_show").length,
      unpriced: [...new Set(list.filter((b) => b.cents <= 0).map((b) => b.service))],
    };
  });
}

// What goes on the invoice. The worked-out amount is listed lesson by lesson; any other amount (a fixed monthly fee) is one line.
export function itemsFor(bill: Bill, amount: number, month: string, unit: string): BillLine[] {
  if (amount === bill.total && bill.lines.length <= 30) return bill.lines;
  return [{ description: `${unit} for ${bill.students.join(" and ")}, ${monthName(month)}`.slice(0, 200), quantity: 1, cents: amount }];
}
