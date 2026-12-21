"use server";
// Cancel, move or mark a booking. These call the same database functions the bot uses, as the signed-in person, so the database
// decides who may do what and writes the notifications itself (client, provider and staff chat; never the person who acted).
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { REPEATS, timeLabel } from "@/lib/calendar";
import { addDays, freeTimes, getHub, midnight, minutesIn, ymdIn } from "@/lib/hub";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const back = (f: FormData, code: string, keep = false, day?: string) => {
  const b = str(f, "back");
  const base = b.startsWith("/dashboard/calendar") || /^\/dashboard(\?|$)/.test(b) ? b : "/dashboard/calendar";
  const u = new URL(base, "http://x");
  u.searchParams.set("m", code);
  if (!keep) u.searchParams.delete("b");
  if (day) u.searchParams.set("d", day);
  redirect(`${u.pathname}${u.search}`);
};

export async function cancelBooking(f: FormData) {
  const id = str(f, "id");
  if (!UUID.test(id)) back(f, "failed");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("cancel_service_booking", { p_booking: id, p_enforce_cutoff: false });
  back(f, error ? "denied" : data === "cancelled" ? "cancelled" : "failed");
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
export type FreeDay = { day: string; label: string; times: { at: string; label: string }[] };
export async function freeDays(service: string, provider: string): Promise<FreeDay[] | null> {
  if (!UUID.test(service) || !UUID.test(provider)) return null;
  const tz = (await getHub()).workspace?.timezone;
  if (!tz) return null;
  let list: string[];
  try { list = await freeTimes(service, provider); } catch { return null; }
  const name = new Intl.DateTimeFormat("en-SG", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
  const days: FreeDay[] = [];
  for (const at of list) {
    const day = ymdIn(tz, new Date(at));
    if (days.at(-1)?.day !== day) days.push({ day, label: name.format(new Date(`${day}T00:00:00Z`)).replace(",", ""), times: [] });
    days.at(-1)!.times.push({ at, label: timeLabel(minutesIn(tz, new Date(at))) });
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
  const supabase = await supabaseServer();
  const book = (start: Date) => supabase.rpc("staff_book", {
    p_workspace: hub.workspace!.id, p_service: service, p_provider: provider, p_start: start.toISOString(),
    p_name: str(f, "name"), p_phone: str(f, "phone") || null, p_email: str(f, "email") || null, p_student_name: str(f, "student") || null,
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
  redirect(`/dashboard/calendar?v=week&d=${day}&b=${row!.booking_id}&m=${code}`);
}
