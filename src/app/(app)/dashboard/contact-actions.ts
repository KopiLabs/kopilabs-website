"use server";
// Customer page: edit details, notes, follow-ups, marketing consent and documents. These run as the signed-in person, so row
// level security decides who may do what (owner, admin and front desk: every customer; staff: only the customers they serve,
// and not documents, account owner or marketing consent). Messages use fixed codes.
import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";
import { getHub, midnight } from "@/lib/hub";
import type { Mistake } from "../Busy";
import { FLASH } from "./customers/[id]/says";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SOURCES = ["bot", "web", "walk_in", "phone", "referral", "other"];
const FILE_TYPES: Record<string, string> = { "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg" };
const back = (id: string, code: string): never => redirect(`/dashboard/customers/${id}?m=${code}`);
const idOf = (f: FormData) => {
  const id = str(f, "id");
  if (!UUID.test(id)) redirect("/dashboard/customers");
  return id;
};

export async function saveContact(f: FormData): Promise<Mistake> {
  const id = idOf(f);
  const name = str(f, "name"), phone = str(f, "phone"), email = str(f, "email"), status = str(f, "status");
  if (name.length < 1 || name.length > 80) return { error: FLASH.name[0] };
  if (phone && !/^[0-9 +()-]{6,20}$/.test(phone)) return { error: FLASH.phone[0] };
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: FLASH.email[0] };
  if (!["active", "paused", "left"].includes(status)) return { error: FLASH.failed[0] };
  const tags = [...new Set(str(f, "tags").split(",").map((t) => t.trim().slice(0, 24)).filter(Boolean))].slice(0, 10);
  const row: Record<string, unknown> = { name, phone, email, status, tags, updated_at: new Date().toISOString() };
  // The account owner and source are only on the form for people allowed to change them.
  if (f.has("source")) {
    const source = str(f, "source");
    if (source && !SOURCES.includes(source)) return { error: FLASH.failed[0] };
    row.source = source || null;
  }
  if (f.has("assigned_to")) {
    const who = str(f, "assigned_to");
    if (who && !UUID.test(who)) return { error: FLASH.failed[0] };
    row.assigned_to = who || null;
  }
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("contacts").update(row).eq("id", id).select("id");
  if (error || !data?.length) return { error: FLASH[error?.message?.includes("team") ? "owner_team" : "denied"][0] };
  back(id, "saved");
}

export async function saveMarketing(f: FormData) {
  const id = idOf(f);
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("contacts").update({ marketing_ok: f.get("marketing_ok") === "on" }).eq("id", id).select("id");
  back(id, error || !data?.length ? "denied" : "saved");
}

export async function addNote(f: FormData) {
  const id = idOf(f), body = str(f, "body"), kind = str(f, "kind") === "health" ? "health" : "note";
  if (body.length < 1 || body.length > 2000) back(id, "note_len");
  const hub = await getHub();
  if (!hub.workspace) redirect("/dashboard/customers");
  const supabase = await supabaseServer();
  const { data: customer } = await supabase.from("contacts").select("id").eq("id", id).eq("workspace_id", hub.workspace!.id).maybeSingle();
  if (!customer) back(id, "denied");
  const { error } = await supabase.from("activity").insert({ workspace_id: hub.workspace!.id, contact_id: id, kind, body, created_by: hub.userId });
  back(id, error ? "denied" : "noted");
}

export async function addFollowUp(f: FormData) {
  const id = idOf(f), title = str(f, "title"), day = str(f, "due"), who = str(f, "assigned_to");
  if (title.length < 1 || title.length > 200) back(id, "fu_title");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) back(id, "fu_date");
  if (who && !UUID.test(who)) back(id, "failed");
  const hub = await getHub();
  if (!hub.workspace) redirect("/dashboard/customers");
  const supabase = await supabaseServer();
  const { error } = await supabase.from("follow_ups").insert({
    workspace_id: hub.workspace!.id, contact_id: id, title, due_at: midnight(day, hub.workspace!.timezone).toISOString(), assigned_to: who || null,
  });
  back(id, error ? "denied" : "fu_added");
}

export async function setFollowUpDone(f: FormData) {
  const id = idOf(f), fu = str(f, "fu");
  if (!UUID.test(fu)) back(id, "failed");
  const hub = await getHub();
  const supabase = await supabaseServer();
  const done = f.get("done") === "1";
  const { data, error } = await supabase.from("follow_ups").update(done ? { done_at: new Date().toISOString(), done_by: hub.userId } : { done_at: null, done_by: null })
    .eq("id", fu).eq("contact_id", id).select("id");
  if (str(f, "from") === "today") redirect(`/dashboard?${/^\d{4}-\d{2}-\d{2}$/.test(str(f, "d")) ? `d=${str(f, "d")}&` : ""}m=${error || !data?.length ? "denied" : "fu_done"}`); // ticked off on the Today page
  back(id, error || !data?.length ? "denied" : done ? "fu_done" : "fu_reopened");
}

export async function uploadFile(f: FormData) {
  const id = idOf(f);
  const file = f.get("file");
  if (!(file instanceof File) || file.size === 0) back(id, "file_none");
  const up = file as File;
  const ext = FILE_TYPES[up.type];
  if (!ext) back(id, "file_type");
  if (up.size > 10 * 1024 * 1024) back(id, "file_big");
  const hub = await getHub();
  if (!hub.workspace) redirect("/dashboard/customers");
  const safe = up.name.replace(/\.[^.]*$/, "").replace(/[^A-Za-z0-9 _-]/g, "").trim().slice(0, 60) || "document";
  const path = `${hub.workspace!.id}/${id}/${randomUUID()}.${ext}`;
  const supabase = await supabaseServer();
  const put = await supabase.storage.from("contact-files").upload(path, up, { contentType: up.type, upsert: false });
  if (put.error) back(id, "denied");
  const { error } = await supabase.from("contact_files").insert({
    workspace_id: hub.workspace!.id, contact_id: id, path, name: `${safe}.${ext}`, size_bytes: up.size, content_type: up.type,
  });
  if (error) {
    await supabase.storage.from("contact-files").remove([path]);
    back(id, "denied");
  }
  back(id, "file_added");
}

export async function deleteFile(f: FormData) {
  const id = idOf(f), fid = str(f, "file");
  if (!UUID.test(fid)) back(id, "failed");
  const supabase = await supabaseServer();
  const { data } = await supabase.from("contact_files").select("path").eq("id", fid).eq("contact_id", id).maybeSingle();
  if (!data) back(id, "denied");
  const { error } = await supabase.from("contact_files").delete().eq("id", fid);
  if (error) back(id, "denied");
  await supabase.storage.from("contact-files").remove([(data as { path: string }).path]);
  back(id, "file_removed");
}
