"use server";
// Add a customer by hand, with everything their page holds. Runs as the signed-in person, so row level security decides who may
// (owner, admin, front desk). The same number is never added twice: that is how records get messy, and the bot finds people by
// phone number. Nothing is sent to anyone.
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { getHub, teamOf } from "@/lib/hub";

export type AddState = { error?: string; existing?: { id: string; name: string } };
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function addCustomer(_: AddState, f: FormData): Promise<AddState> {
  const hub = await getHub();
  if (!hub.workspace || hub.role === "provider") return { error: "You can't add customers." };
  const name = str(f, "name"), phone = str(f, "phone"), email = str(f, "email"), source = str(f, "source");
  const status = str(f, "status") || "active", who = str(f, "assigned_to");
  if (!name || name.length > 80) return { error: "Enter a name (up to 80 letters)." };
  if (phone && !/^[0-9 +()-]{6,20}$/.test(phone)) return { error: "That phone number looks wrong." };
  if (email && (email.length > 120 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) return { error: "That email looks wrong." };
  if (source && !["walk_in", "phone", "referral", "web", "other"].includes(source)) return { error: "Pick where they came from." };
  if (!["active", "paused", "left"].includes(status)) return { error: "Pick a status." };
  if (who && (!UUID.test(who) || !(await teamOf(hub.workspace)).some((t) => t.user_id === who))) return { error: "The account owner must be on the team." };

  const text = (k: string) => f.getAll(k).map((x) => String(x).trim().slice(0, 80));
  const levels = text("child_level"), schools = text("child_school");
  const children = text("child_name").map((n, i) => ({ name: n, level: levels[i] ?? "", school: schools[i] ?? "" })).slice(0, 10);
  if (children.some((c) => !c.name && (c.level || c.school))) return { error: "Add a name for each one, or clear the row." };
  const tags = [...new Set(str(f, "tags").split(",").map((t) => t.trim().slice(0, 24)).filter(Boolean))].slice(0, 10);

  const supabase = await supabaseServer();
  const w = hub.workspace.id;
  let same = supabase.from("contacts").select("id,name").eq("workspace_id", w).eq("kind", "parent");
  if (phone) {
    const { data: key, error } = await supabase.rpc("phone_key", { p: phone });
    if (error || String(key ?? "").length < 8) return { error: "That phone number looks wrong." };
    same = same.eq("phone_key", key as string);
  } else {
    same = same.eq("phone_key", "").ilike("name", name.replace(/[\\%_]/g, "\\$&"));
  }
  const found = await same.limit(1);
  if (found.error) return { error: "Couldn't check for duplicates. Try again." };
  if (found.data.length) return { existing: found.data[0] as { id: string; name: string } };

  const marketing = f.get("marketing_ok") === "on";
  const { data, error } = await supabase.from("contacts").insert({
    workspace_id: w, kind: "parent", name, phone, email, status, tags, channel: "crm", source: source || null,
    assigned_to: who || null, marketing_ok: marketing, marketing_ok_at: marketing ? new Date().toISOString() : null,
  }).select("id").single();
  if (error || !data) return { error: "Couldn't save. Try again." };
  const id = data.id as string;

  // the rest hangs off the new customer; if any part fails, say so on their page rather than losing the customer
  const extras: PromiseLike<{ error: unknown }>[] = [];
  const kids = children.filter((c) => c.name).map((c) => ({ workspace_id: w, kind: "student", parent_id: id, ...c }));
  if (kids.length) extras.push(supabase.from("contacts").insert(kids));
  const values = [...f.entries()]
    .filter(([k, v]) => k.startsWith("f_") && UUID.test(k.slice(2)) && String(v).trim())
    .slice(0, 30)
    .map(([k, v]) => ({ contact_id: id, field_id: k.slice(2), workspace_id: w, value: String(v).trim().slice(0, 500) }));
  if (values.length) extras.push(supabase.from("contact_field_values").insert(values));
  const notes = (["note", "health"] as const)
    .map((kind) => ({ workspace_id: w, contact_id: id, kind, body: str(f, kind).slice(0, 2000), created_by: hub.userId }))
    .filter((n) => n.body);
  if (notes.length) extras.push(supabase.from("activity").insert(notes));
  const failed = (await Promise.all(extras)).some((r) => r.error);

  redirect(`/dashboard/customers/${id}?m=${failed ? "partial" : "saved"}`);
}
