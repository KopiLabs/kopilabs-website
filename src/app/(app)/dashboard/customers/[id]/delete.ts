"use server";
// Removing a customer for good: owner and admin only. Their students, notes, messages and files go with them.
// Past bookings stay (unlinked, with the name written on them) so reports still add up.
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

  const kids = await db.from("contacts").select("id").eq("workspace_id", ws).eq("parent_id", id);
  if (kids.error) redirect(`${page}?m=failed`);
  const ids = [id, ...(kids.data ?? []).map((k) => k.id as string)];

  const upcoming = await db.from("bookings").select("id", { count: "exact", head: true }).eq("workspace_id", ws)
    .eq("status", "confirmed").gt("start_at", new Date().toISOString())
    .or(`parent_contact_id.in.(${ids.join(",")}),student_contact_id.in.(${ids.join(",")})`);
  if (upcoming.error) redirect(`${page}?m=failed`);
  if (upcoming.count) redirect(`${page}?m=del_upcoming`);

  const files = await db.from("contact_files").select("path").eq("workspace_id", ws).in("contact_id", ids);
  if (files.error) redirect(`${page}?m=failed`);

  // one statement, so the family goes together or not at all
  const gone = await db.from("contacts").delete().eq("workspace_id", ws).in("id", ids).select("id");
  if (gone.error || !gone.data?.length) redirect(`${page}?m=failed`);

  const paths = (files.data ?? []).map((x) => x.path as string);
  if (paths.length) {
    const { error } = await db.storage.from("contact-files").remove(paths);
    if (error) console.error("Customer deleted but their files were not removed", ws, id, error.message);
  }
  redirect("/dashboard/customers?m=deleted");
}
