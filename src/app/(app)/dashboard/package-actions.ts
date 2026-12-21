"use server";
// Package credits on a customer's page (lessons, appointments, whatever the business calls a booking): the team ticks one off, or puts one back. Owner, admin and front desk; the database
// checks who is asking and never lets the count go below 0 or above what was bought.
import { redirect } from "next/navigation";
import { getHub } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function useCredit(f: FormData) {
  const hub = await getHub();
  const id = String(f.get("id") ?? ""), customer = String(f.get("customer") ?? ""), delta = Number(f.get("delta"));
  if (!hub.workspace || hub.role === "provider" || !UUID.test(id) || !UUID.test(customer) || (delta !== 1 && delta !== -1)) redirect("/dashboard/customers");
  const { error } = await (await supabaseServer()).rpc("use_package_session", { p_package: id, p_delta: delta });
  redirect(`/dashboard/customers/${customer}?m=${error ? "pkgfail" : delta === 1 ? "pkgused" : "pkgback"}`);
}
