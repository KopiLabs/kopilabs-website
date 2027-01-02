"use server";
// Cancel, move or mark a booking. These call the same database functions the bot uses, as the signed-in person, so the database
// decides who may do what and writes the notifications itself (client, provider and staff chat; never the person who acted).
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { REPEATS, timeLabel } from "@/lib/calendar";
import { addDays, freeTimes, getHub, lessonTimes, midnight, minutesIn, weeklyAfter, workingHours, ymdIn } from "@/lib/hub";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// The browser keeps a copy of each page by its address. Without this, doing the same thing twice ends on the same address and shows the old copy.
const fresh = () => revalidatePath("/dashboard", "layout");
const back = (f: FormData, code: string, keep = false, day?: string) => {
  const b = str(f, "back");
  const base = b.startsWith("/dashboard/calendar") || /^\/dashboard(\?|$)/.test(b) ? b : "/dashboard/calendar";
  const u = new URL(base, "http://x");
  u.searchParams.set("m", code);
  if (!keep) u.searchParams.delete("b");
  if (day) u.searchParams.set("d", day);
  fresh();
  redirect(`${u.pathname}${u.search}`);
};

export async function cancelBooking(f: FormData) {
  const id = str(f, "id");
  if (!UUID.test(id)) back(f, "failed");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("cancel_service_booking", { p_booking: id, p_enforce_cutoff: false });
  back(f, error ? "denied" : data === "cancelled" ? "cancelled" : "failed");
}

// This booking and the weekly ones after it. Only the ones that were listed when they pressed it and are still on that weekday and time.
export async function cancelWeekly(f: FormData) {
  const id = str(f, "id"), listed = new Set(str(f, "ids").split(","));
  const w = (await getHub()).workspace;
  if (!UUID.test(id) || !w) back(f, "failed");
  const after = ((await weeklyAfter(w!, [id])).get(id) ?? []).filter((x) => listed.has(x.id));
  const supabase = await supabaseServer();
  let done = 0;
  for (const b of [id, ...after.map((x) => x.id)]) { // one after another, so the messages go out in date order
    const { data, error } = await supabase.rpc("cancel_service_booking", { p_booking: b, p_enforce_cutoff: false });
    if (!error && data === "cancelled") done++;
    else if (b === id) back(f, error ? "denied" : "failed"); // the first one didn't work: leave the rest alone
  }
  back(f, `cancelled_${done}_${listed.size + 1}`);
}

export async function rescheduleBooking(f: FormData) {
  const id = str(f, "id"), when = str(f, "when");
  if (!UUID.test(id) || Number.isNaN(Date.parse(when))) back(f, "failed", true);
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("reschedule_booking", { p_booking: id, p_new_start: new Date(when).toISOString(), p_enforce_cutoff: false });
  const hub = await getHub();
  if (!error && data === "rescheduled" && hub.workspace) back(f, "rescheduled", true, ymdIn(hub.workspace.timezone, new Date(when))); // show the day it moved to
  back(f, error ? "denied" : data === "rescheduled" ? "rescheduled" : data === "unavailable" ? "unavailable" : "failed", true);
}

// Change a whole lesson: service, person, day, time, length and how many people it holds. The database does it for everyone in the lesson or
// not at all, checks it, and tells people when the time or the person is new.
const SAID: Record<string, string> = { changed: "marked", moved: "changed", stale: "stale", unavailable: "unavailable", clash: "clash", full: "full", not_eligible: "level" };
export async function saveLesson(f: FormData) {
  const ids = str(f, "ids").split(","), when = str(f, "when"), service = str(f, "service"), provider = str(f, "provider"), minutes = Number(str(f, "minutes")), places = Number(str(f, "places"));
  if (!ids.length || ids.length > 100 || ![...ids, service, provider].every((x) => UUID.test(x)) || Number.isNaN(Date.parse(when)) || !Number.isInteger(minutes)) back(f, "failed", true);
  if (!Number.isInteger(places) || places < 1 || places > 100) back(f, "size", true);
  const w = (await getHub()).workspace;
  if (!w) back(f, "failed", true);
  const supabase = await supabaseServer(), start = new Date(when);
  // The form sends the whole lesson, so if somebody else changed it while it was open, saving would quietly undo that. Stop and show it instead.
  const { data: live } = await supabase.from("bookings").select("start_at,end_at,service_id,provider_id,capacity,service:services(capacity)").eq("workspace_id", w!.id).in("id", ids).neq("status", "cancelled");
  const looks = (live ?? []).map((b) => [Date.parse(b.start_at), Math.round((Date.parse(b.end_at) - Date.parse(b.start_at)) / 6e4), b.service_id, b.provider_id, b.capacity ?? (b.service as unknown as { capacity: number } | null)?.capacity ?? 1].join("|"));
  if (looks.length !== ids.length || looks.some((x) => x !== str(f, "was"))) back(f, "beaten", true, live?.[0] && ymdIn(w!.timezone, new Date(live[0].start_at)));
  const { data, error } = await supabase.rpc("staff_change_lesson", { p_bookings: ids, p_service: service, p_provider: provider, p_start: start.toISOString(), p_minutes: minutes, p_capacity: places });
  const code = error ? (/Not allowed/.test(error.message) ? "denied" : "failed") : SAID[data as string] ?? "failed";
  back(f, code, true, data === "moved" ? ymdIn(w!.timezone, start) : undefined); // show the day it is on now
}

// Free times in the next 5 weeks (or around its own day when that is further away) if this lesson had another service, person, length or
// number of places. null = it didn't load.
export async function timesFor(ids: string[], own: string, l: { service: string; provider: string; minutes: number; places: number }): Promise<(Start & { dayLabel: string })[] | null> {
  if (!Array.isArray(ids) || ids.length > 100 || ![...ids, l.service, l.provider].every((x) => UUID.test(x)) || Number.isNaN(Date.parse(own))) return null;
  const w = (await getHub()).workspace;
  if (!w) return null;
  const today = ymdIn(w.timezone, new Date()), day = ymdIn(w.timezone, new Date(own)), from = day > addDays(today, 28) ? addDays(day, -7) : today;
  const name = new Intl.DateTimeFormat("en-SG", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
  try {
    const list = await lessonTimes(ids, l, from, addDays(from, 35));
    return list.map((at) => { const d = new Date(at), day = ymdIn(w.timezone, d), min = minutesIn(w.timezone, d); return { at, day, dayLabel: name.format(new Date(`${day}T00:00:00Z`)), min, label: timeLabel(min) }; });
  } catch { return null; }
}

// The times a lesson can be dragged to on the days on screen, whose lesson it is, and which of those days they don't work. null = it didn't load.
export type Start = { at: string; day: string; min: number; label: string };
export type Starts = { list: Start[]; who: string; off: string[] };
export async function startsFor(booking: string, first: string, last: string): Promise<Starts | null> {
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  if (!UUID.test(booking) || !DAY.test(first) || !DAY.test(last)) return null;
  const w = (await getHub()).workspace;
  if (!w) return null;
  const supabase = await supabaseServer();
  const { data: b } = await supabase.from("bookings").select("start_at,end_at,service_id,provider_id,capacity,service:services(capacity),provider:providers(name)").eq("workspace_id", w.id).eq("id", booking).maybeSingle();
  if (!b?.service_id || !b.provider_id) return null;
  const { data: all } = await supabase.from("bookings").select("id").eq("workspace_id", w.id).eq("service_id", b.service_id).eq("provider_id", b.provider_id).eq("start_at", b.start_at).neq("status", "cancelled");
  const lesson = { service: b.service_id, provider: b.provider_id, minutes: Math.round((Date.parse(b.end_at) - Date.parse(b.start_at)) / 6e4), places: b.capacity ?? (b.service as unknown as { capacity: number } | null)?.capacity ?? 1 };
  try {
    const [times, hours] = await Promise.all([
      lessonTimes((all ?? []).map((x) => x.id), lesson, first, last),
      workingHours(w, first, last),
    ]);
    const off: string[] = [];
    for (let d = first, n = 0; d <= last && n < 7; d = new Date(Date.parse(`${d}T00:00:00Z`) + 864e5).toISOString().slice(0, 10), n++) {
      const open = hours(b.provider_id, d);
      if (open !== null && !open?.length) off.push(d);
    }
    const list = times.filter((at) => Date.parse(at) !== Date.parse(b.start_at)).map((at) => { const d = new Date(at), min = minutesIn(w.timezone, d); return { at, day: ymdIn(w.timezone, d), min, label: timeLabel(min) }; });
    return { list, who: (b.provider as unknown as { name: string } | null)?.name ?? "This person", off };
  } catch { return null; }
}

// Correct who a booking is for. This is the customer's own record, so it changes everywhere: their page, and their other bookings under the
// old name. The form sends one name when the person booked for themselves, and then both records follow it.
export async function editBooking(f: FormData) {
  const id = str(f, "id"), student = str(f, "student"), phone = str(f, "phone"), email = str(f, "email");
  if (!UUID.test(id)) back(f, "failed", true);
  if (!student || student.length > 80 || (f.has("name") && (!str(f, "name") || str(f, "name").length > 80))) back(f, "name", true);
  if (phone && !/^[0-9 +()-]{6,20}$/.test(phone)) back(f, "phone", true);
  if (email && (email.length > 120 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) back(f, "email", true);
  const supabase = await supabaseServer(), w = (await getHub()).workspace;
  if (!w) back(f, "failed", true);
  const { data: b } = await supabase.from("bookings").select("student_name,student_contact_id,parent_contact_id").eq("workspace_id", w!.id).eq("id", id).maybeSingle();
  if (!b) back(f, "failed", true);
  const old = b!, updated_at = new Date().toISOString();
  // the booking goes last: if something before it fails, trying again still knows the old name
  if (old.parent_contact_id && f.has("phone")) {
    const { data, error } = await supabase.from("contacts").update({ name: f.has("name") ? str(f, "name") : student, phone, email, updated_at }).eq("workspace_id", w!.id).eq("id", old.parent_contact_id).select("id");
    if (error || !data?.length) back(f, error ? "failed" : "denied", true);
  }
  if (student !== old.student_name) {
    if (old.student_contact_id && old.student_contact_id !== old.parent_contact_id) {
      const { data, error } = await supabase.from("contacts").update({ name: student, updated_at }).eq("workspace_id", w!.id).eq("id", old.student_contact_id).select("id");
      if (error || !data?.length) back(f, error ? "failed" : "denied", true);
    }
    if (old.student_contact_id) {
      const { error } = await supabase.from("bookings").update({ student_name: student }).eq("workspace_id", w!.id).eq("student_contact_id", old.student_contact_id).eq("student_name", old.student_name).neq("id", id);
      if (error) back(f, "failed", true);
    }
    const { data, error } = await supabase.from("bookings").update({ student_name: student }).eq("workspace_id", w!.id).eq("id", id).select("id");
    if (error || !data?.length) back(f, error ? "failed" : "denied", true);
  }
  back(f, "marked", true);
}

export async function markBooking(f: FormData) {
  const id = str(f, "id"), status = str(f, "status");
  if (!UUID.test(id) || !["attended", "no_show", "confirmed"].includes(status)) back(f, "failed", true);
  const supabase = await supabaseServer();
  const { data: row } = await supabase.from("bookings").select("start_at,status").eq("id", id).maybeSingle();
  if (!row || row.status === "cancelled") back(f, "failed", true);
  if (status !== "confirmed" && new Date(row!.start_at).getTime() > Date.now()) back(f, "early", true);
  const { data, error } = await supabase.from("bookings").update({ status }).eq("id", id).neq("status", "cancelled").select("id");
  back(f, error || !data?.length ? "denied" : "marked", true);
}

// The next 3 weeks of free times for one person and service, by day, for the New booking questions. null = it didn't load.
// `taken` and `places` are there when it is a group lesson that already has people in it.
export type FreeDay = { day: string; label: string; times: { at: string; label: string; taken?: number; places?: number | null }[] };
export async function freeDays(service: string, provider: string): Promise<FreeDay[] | null> {
  if (!UUID.test(service) || !UUID.test(provider)) return null;
  const w = (await getHub()).workspace, tz = w?.timezone;
  if (!w || !tz) return null;
  let list: string[];
  try { list = await freeTimes(service, provider); } catch { return null; }
  const there = new Map<number, { taken: number; places: number | null }>();
  if (list.length) {
    const supabase = await supabaseServer();
    const { data, error } = await supabase.from("bookings").select("start_at,capacity").eq("workspace_id", w.id).eq("service_id", service).eq("provider_id", provider).neq("status", "cancelled")
      .gte("start_at", list[0]).lte("start_at", list[list.length - 1]).limit(1000);
    if (error) return null;
    for (const b of data ?? []) { const t = Date.parse(b.start_at), x = there.get(t); there.set(t, { taken: (x?.taken ?? 0) + 1, places: b.capacity ?? x?.places ?? null }); }
  }
  const name = new Intl.DateTimeFormat("en-SG", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
  const days: FreeDay[] = [];
  for (const at of list) {
    const day = ymdIn(tz, new Date(at));
    if (days.at(-1)?.day !== day) days.push({ day, label: name.format(new Date(`${day}T00:00:00Z`)).replace(",", ""), times: [] });
    days.at(-1)!.times.push({ at, label: timeLabel(minutesIn(tz, new Date(at))), ...there.get(Date.parse(at)) });
  }
  return days;
}

// Staff add a booking (phone call, walk-in). The database finds or creates the client by phone and applies the normal rules.
// A problem comes back as a message code, so the form stays open with everything that was typed.
export async function staffBook(_: { problem: string } | null, f: FormData): Promise<{ problem: string } | null> {
  const service = str(f, "service"), provider = str(f, "provider"), when = str(f, "when");
  if (!UUID.test(service) || !UUID.test(provider) || Number.isNaN(Date.parse(when)) || str(f, "name").length < 1) return { problem: str(f, "name") ? "failed" : "name" };
  const hub = await getHub();
  if (!hub.workspace) return { problem: "failed" };
  // How many people this one lesson can hold, only sent when it was changed.
  const size = str(f, "size");
  if (size && !(Number.isInteger(Number(size)) && Number(size) >= 1 && Number(size) <= 100)) return { problem: "size" };
  const supabase = await supabaseServer();
  const book = (start: Date) => supabase.rpc("staff_book", {
    p_workspace: hub.workspace!.id, p_service: service, p_provider: provider, p_start: start.toISOString(),
    p_name: str(f, "name"), p_phone: str(f, "phone") || null, p_email: str(f, "email") || null, p_student_name: str(f, "student") || null,
    ...(size ? { p_capacity: Number(size) } : {}),
  });
  const { data, error } = await book(new Date(when));
  if (error) {
    const m = error.message;
    return { problem: /Phone number/.test(m) ? "phone" : /Email/.test(m) ? "email" : /name/i.test(m) ? "name" : /Not allowed/.test(m) ? "denied" : "failed" };
  }
  const row = (data as { booking_id: string; client_on_bot: boolean }[] | null)?.[0];
  if (!row) return { problem: "unavailable" };
  const tz = hub.workspace!.timezone, day = ymdIn(tz, new Date(when));
  let code = row!.client_on_bot ? "created" : "created_off";

  // Repeat weekly: the same local time on the following weeks, one after another so they all find the same customer.
  // A week that isn't free is left out and named in the message; the others stay booked.
  const weeks = REPEATS.find((n) => n === Number(str(f, "repeat"))) ?? 1;
  if (weeks > 1) {
    const minute = minutesIn(tz, new Date(when)), missed: string[] = [];
    for (let i = 1; i < weeks; i++) {
      const d = addDays(day, i * 7);
      const next = await book(new Date(midnight(d, tz).getTime() + minute * 60000));
      if (next.error || !(next.data as unknown[] | null)?.length) missed.push(d);
    }
    code = `repeat${row!.client_on_bot ? "" : "_off"}_${weeks}${missed.map((d) => `_${d}`).join("")}`;
  }
  fresh();
  redirect(`/dashboard/calendar?v=week&d=${day}&b=${row!.booking_id}&m=${code}`);
}
