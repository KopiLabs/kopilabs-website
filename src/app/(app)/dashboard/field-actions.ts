"use server";
// Customer fields: owner and admin decide the boxes, the team fills them in. The database enforces who may do what and what fits each box.
import { redirect } from "next/navigation";
import { getHub } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TYPES = ["text", "number", "date", "select", "checkbox"];
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const done = (m: string): never => redirect(`/dashboard/settings/fields?m=${m}`);
const choices = (raw: string) => [...new Set(raw.split(/\n|,/).map((s) => s.trim().slice(0, 40)).filter(Boolean))].slice(0, 30);
const why = (e: { code?: string; hint?: string }) => (e.code === "23505" ? "dup" : e.hint === "too_many" ? "many" : "failed");

async function admin() {
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) redirect("/dashboard");
  return { w: hub.workspace!, db: await supabaseServer() };
}

export async function addField(f: FormData) {
  const { w, db } = await admin();
  const label = str(f, "label").slice(0, 40), type = str(f, "type"), options = choices(str(f, "options"));
  if (!label || !TYPES.includes(type)) done("name");
  if (type === "select" && options.length < 2) done("choices");
  const { data: last } = await db.from("custom_fields").select("sort").eq("workspace_id", w.id).eq("entity", "contact").order("sort", { ascending: false }).limit(1);
  const { error } = await db.from("custom_fields").insert({
    workspace_id: w.id, entity: "contact", key: `f_${crypto.randomUUID().slice(0, 8)}`, label, type,
    options: type === "select" ? options : [], staff_can_see: str(f, "who") !== "not_staff", sort: (last?.[0]?.sort ?? 0) + 1,
  });
  done(error ? why(error) : "added");
}

export async function editField(f: FormData) {
  const { w, db } = await admin();
  const id = str(f, "id"), label = str(f, "label").slice(0, 40);
  if (!UUID.test(id) || !label) done("name");
  const change: Record<string, unknown> = { label, staff_can_see: str(f, "who") !== "not_staff" };
  if (f.has("options")) {
    const options = choices(str(f, "options"));
    if (options.length < 2) done("choices");
    change.options = options;
  }
  const { error } = await db.from("custom_fields").update(change).eq("id", id).eq("workspace_id", w.id);
  done(error ? why(error) : "saved");
}

// Removing only hides the box, so the answers are never lost by accident.
export async function setFieldHidden(f: FormData) {
  const { w, db } = await admin();
  const id = str(f, "id"), hidden = str(f, "hidden") === "1";
  if (!UUID.test(id)) done("failed");
  const { error } = await db.from("custom_fields").update({ hidden }).eq("id", id).eq("workspace_id", w.id);
  done(error ? why(error) : hidden ? "removed" : "restored");
}

export async function moveField(f: FormData) {
  const { w, db } = await admin();
  const id = str(f, "id"), up = str(f, "dir") === "up";
  const { data } = await db.from("custom_fields").select("id,sort").eq("workspace_id", w.id).eq("entity", "contact").eq("hidden", false).order("sort").order("label");
  const list = data ?? [];
  const i = list.findIndex((x) => x.id === id), j = up ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) done("saved");
  [list[i], list[j]] = [list[j], list[i]];
  const results = await Promise.all(list.map((x, n) => db.from("custom_fields").update({ sort: n + 1 }).eq("id", x.id).eq("workspace_id", w.id)));
  done(results.some((r) => r.error) ? "failed" : "saved");
}

// The boxes on one customer's page. An emptied box removes its answer.
export async function saveFieldValues(f: FormData) {
  const hub = await getHub();
  const contact = str(f, "contact");
  if (!hub.workspace || !UUID.test(contact)) redirect("/dashboard/customers");
  const db = await supabaseServer();
  const ids = str(f, "fields").split(",").filter((x) => UUID.test(x)).slice(0, 30);
  const put: { contact_id: string; field_id: string; workspace_id: string; value: string }[] = [], drop: string[] = [];
  for (const id of ids) {
    const value = str(f, `f_${id}`).slice(0, 500);
    if (value) put.push({ contact_id: contact, field_id: id, workspace_id: hub.workspace!.id, value });
    else drop.push(id);
  }
  const a = put.length ? await db.from("contact_field_values").upsert(put, { onConflict: "contact_id,field_id" }) : null;
  const b = drop.length ? await db.from("contact_field_values").delete().eq("contact_id", contact).in("field_id", drop) : null;
  redirect(`/dashboard/customers/${contact}?m=${a?.error || b?.error ? "failed" : "saved"}`);
}
