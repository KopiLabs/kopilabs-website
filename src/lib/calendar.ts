// Shared by the Today and Calendar pages: provider colours, grouping bookings into lessons, small time helpers.
import type { BookingRow, Provider } from "@/lib/hub";

// One per person, in order. bg, bd and tx are the soft block; so is the filled one, dark enough for white text.
export const TINTS = [
  { bg: "#e7f2f1", bd: "#2f8f8a", tx: "#1c5a56", so: "#27756f" },
  { bg: "#fbebe6", bd: "#c9432a", tx: "#8a2e1c", so: "#b93a23" },
  { bg: "#f7eee2", bd: "#b57b3e", tx: "#6b4520", so: "#8f5c28" },
  { bg: "#edf3e3", bd: "#6f9a36", tx: "#43611c", so: "#537a25" },
  { bg: "#e8eef8", bd: "#4a7bc4", tx: "#274a80", so: "#3563a8" },
  { bg: "#f1eaf7", bd: "#8f62b5", tx: "#563576", so: "#7a4fa0" },
  { bg: "#fbe9f0", bd: "#c9558a", tx: "#85294f", so: "#b03a6e" },
  { bg: "#e9edf1", bd: "#64748b", tx: "#37424f", so: "#55606e" },
];
export const REPEATS = [4, 8, 12]; // how many weeks a new booking can repeat for
// minutes from midnight: hourLabel(540) = "9 am", timeLabel(555) = "9:15 am"
export const hourLabel = (m: number) => { const h = Math.floor(m / 60) % 24; return `${((h + 11) % 12) + 1} ${h < 12 ? "am" : "pm"}`; };
export const timeLabel = (m: number) => hourLabel(m).replace(" ", `:${String(m % 60).padStart(2, "0")} `);
const GREY = { bg: "#f1eeea", bd: "#8c847c", tx: "#4a433d", so: "#6a625b" }; // someone hidden in Settings, or nobody
export const tintFor = (all: Provider[], id: string | null) => { const i = all.findIndex((p) => p.id === id); return i < 0 ? GREY : TINTS[i % TINTS.length]; };

export type Lesson = { key: string; start: string; end: string; title: string; trial: boolean; capacity: number; provider: Provider | null; providerId: string | null; students: string[]; status: BookingRow["status"]; bookings: { id: string; name: string; status: BookingRow["status"]; by: string | null }[] };

export function groupLessons(rows: BookingRow[], providers: Provider[]): Lesson[] {
  // One lesson can have several students (a group class): same service, same provider, same start.
  const map = new Map<string, Lesson>();
  for (const b of rows) {
    const key = `${b.provider_id}|${b.service_id}|${b.start_at}`;
    const hit = map.get(key);
    if (hit) { hit.students.push(b.student_name); hit.bookings.push({ id: b.id, name: b.student_name, status: b.status, by: b.parent?.name ?? null }); }
    else
      map.set(key, {
        key, start: b.start_at, end: b.end_at, title: b.service?.name ?? "Booking", trial: !!b.service?.is_trial, capacity: b.capacity ?? b.service?.capacity ?? 1,
        providerId: b.provider_id, provider: providers.find((p) => p.id === b.provider_id) ?? (b.provider ? { id: b.provider_id ?? "", name: b.provider.name, user_id: null } : null),
        students: [b.student_name], status: b.status, bookings: [{ id: b.id, name: b.student_name, status: b.status, by: b.parent?.name ?? null }],
      });
  }
  return [...map.values()];
}

// How many people one lesson can hold, to choose from (any number up to 100 works).
export const PLACES = [1, 2, 3, 4, 5, 6, 8, 10];
