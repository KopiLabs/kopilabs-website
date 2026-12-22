"use server";
// Erasing a customer for good: owner and admin only. Their students, notes, messages, files and every copy of their name, phone
// and chat id go with them. Invoices and payments stay (the business must keep its accounts); past bookings stay without the name.
import { redirect } from "next/navigation";
import { getHub } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tidy = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

export async function deleteCustomer(f: FormData) {
  const hub = await getHub();
  const id = String(f.get("id") ?? "");
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin") || !UUID.test(id)) redirect("/dashboard/customers");
  const ws = hub.workspace!.id, page = `/dashboard/customers/${id}`;
  const db = await supabaseServer();

  const { data: cust } = await db.from("contacts").select("id,name").eq("id", id).eq("workspace_id", ws).maybeSingle();
  if (!cust) redirect("/dashboard/customers");
  if (tidy(String(f.get("confirm") ?? "")) !== tidy(cust!.name as string)) redirect(`${page}?m=del_name`);

  // One database call does it all in one transaction: the customer and their children, every copy of their name, phone and
  // chat id, and the private invoice links. Invoices and payments stay (the business must keep its accounts).
  const gone = await db.rpc("erase_customer", { p_workspace: ws, p_contact: id });
  if (gone.error) redirect(`${page}?m=${gone.error.code === "P0001" ? "del_upcoming" : "failed"}`);

  const paths = ((gone.data as { file_paths?: string[] } | null)?.file_paths ?? []);
  if (paths.length) {
    const { error } = await db.storage.from("contact-files").remove(paths);
    if (error) console.error("Customer erased but their files were not removed", ws, id, error.message);
  }
  redirect("/dashboard/customers?m=deleted");
}
