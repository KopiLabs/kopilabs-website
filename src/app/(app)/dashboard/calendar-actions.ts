"use server";
// Remembers on this device how someone likes their week laid out: by time (the hour grid) or by person (one row each).
import { cookies } from "next/headers";

export async function setWeekLayout(f: FormData) {
  (await cookies()).set("week_layout", f.get("layout") === "person" ? "person" : "time", { path: "/dashboard", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true });
}

// Closed days: the whole business is shut on a date, all day or for some hours. Only the owner or an admin can; the database checks that.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getHub } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";

const YMD = /^\d{4}-\d{2}-\d{2}$/;
// Back to the view and the people they were looking at. The refresh is for doing the same thing twice: the browser would show its old copy.
const goBack = (f: FormData, day: string, m: string): never => {
  const v = String(f.get("v")), who = String(f.get("p") ?? "").split(",").filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 50).join(",");
  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/calendar?v=${v === "day" || v === "week" ? v : "month"}&d=${YMD.test(day) ? day : ""}${who ? `&p=${who}` : ""}&closed=1&m=${m}`);
};
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const CLOSE_ERRORS: Record<string, string> = { time: "closed_time", past: "closed_past", too_far: "closed_far", already: "closed_already", too_many: "closed_many", not_allowed: "closed_denied" };

export async function closeDay(f: FormData) {
  const day = String(f.get("day") ?? ""), reason = String(f.get("reason") ?? "").trim().slice(0, 80);
  const hub = await getHub();
  const back = (m: string, d = day) => goBack(f, d, m);
  if (!hub.workspace || !YMD.test(day)) back("closed_failed", "");
  // "Part of the day" sends from and to; "All day" sends neither
  const from = String(f.get("from") ?? ""), to = String(f.get("to") ?? ""), part = f.has("from") || f.has("to");
  if (part && !(HM.test(from) && HM.test(to) && from < to)) back("closed_time");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("close_day", { p_workspace: hub.workspace!.id, p_day: day, p_reason: reason || null, ...(part ? { p_start: from, p_end: to } : {}) });
  if (part && error?.code === "PGRST202") back("closed_soon"); // the database doesn't have the closed_hours migration yet
  if (error) back(CLOSE_ERRORS[(error as { hint?: string }).hint ?? ""] ?? "closed_failed");
  back(typeof data === "number" && data > 0 ? `closed_${part ? "part_" : ""}warn${Math.min(data, 99)}` : part ? "closed_part_ok" : "closed_ok");
}

// "Keep them": this person has seen the lessons on a closed day and is fine with it. Remembered on this device, for this closure only,
// so closing the same day again asks again.
export async function keepLessons(f: FormData) {
  const jar = await cookies();
  const keys = String(f.get("keys") ?? "").split(".").filter((k) => /^[0-9a-f]{16}$/.test(k));
  const all = [...new Set([...(jar.get("kept_lessons")?.value ?? "").split(".").filter(Boolean), ...keys])].slice(-200);
  jar.set("kept_lessons", all.join("."), { path: "/dashboard", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true });
}

export async function reopenDay(f: FormData) {
  const day = String(f.get("day") ?? "");
  const hub = await getHub();
  if (!hub.workspace || !YMD.test(day)) goBack(f, "", "closed_failed");
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("reopen_day", { p_workspace: hub.workspace!.id, p_day: day });
  goBack(f, day, error ? "closed_failed" : "reopened");
}
