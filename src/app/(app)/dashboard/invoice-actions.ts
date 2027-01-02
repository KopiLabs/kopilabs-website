"use server";
// Invoices: owner and admin only. The database numbers each invoice, works out the total and decides who may do what;
// this file only checks what was typed. No GST (the business is not registered). Nothing is sent to anyone.
import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { getHub, vocab, ymdIn } from "@/lib/hub";
import { isMonth, itemsFor, monthRef } from "@/lib/month-bill";
import { loadMonth } from "@/lib/month-bill-data";
import { supabaseServer } from "@/lib/supabase";
import { paynowProxy } from "@/lib/paynow";
import type { Mistake } from "../Busy";
import { FLASH } from "./invoices/[id]/says";

export type InvoiceState = { error?: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROOF_TYPES: Record<string, string> = { "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg" };
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const WHY: Record<string, string> = {
  not_allowed: "Only the owner and admin can do this.", items: "Check the items: each needs a description, a quantity and a price.",
  customer: "Choose a customer.", due: "The due date cannot be in the past.", status: "That change is not allowed.",
  reference: "That reference is too long (100 characters at most).", proof: "That file does not belong to this invoice.",
  discount: "The discount cannot be more than the items.", method: "Choose how it was paid.", months: "Choose between 2 and 24 monthly payments.", first_due: "The first payment cannot be due before the invoice date.", plan_locked: "The plan cannot be changed once a payment has been recorded.", amount: "Enter an amount above $0 and no more than the balance due. If the customer paid more than the invoice, record only the balance here and keep the extra to return or credit to them.", duplicate: "This looks like a payment that was already recorded. Check the payment history before recording it again.", reason: "Say why the payment is being undone.", note: "Add a short note explaining why.", has_payments: "Refund or undo the money received before voiding this invoice.", refund_amount: "Enter an amount above $0 and no more than the money received, after earlier refunds.", refund_reason: "Say why the refund is being made.", refund_none: "There is no money received to refund on this invoice.", refunded: "Part of this money has been refunded. Undo the refund first.", used: "Some lessons from this invoice are already used.", paid_on: "The payment date must be between the invoice date and today.", void: "A void invoice has no link.",
};

async function manager() {
  const hub = await getHub();
  if (!hub.workspace || (hub.role !== "owner" && hub.role !== "admin")) redirect("/dashboard");
  return { w: hub.workspace!, db: await supabaseServer() };
}

export async function createInvoice(_: InvoiceState, f: FormData): Promise<InvoiceState> {
  const { w, db } = await manager();
  const customer = str(f, "customer"), due = str(f, "due");
  if (!UUID.test(customer)) return { error: WHY.customer };
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return { error: "That due date looks wrong." };
  const desc = f.getAll("description").map((x) => String(x).trim()), qty = f.getAll("quantity").map(String), price = f.getAll("price").map(String), pkg = f.getAll("package_id").map(String);
  const items = [];
  for (let i = 0; i < desc.length; i++) {
    if (!desc[i] && !String(price[i] ?? "").trim()) continue; // an empty row is ignored
    const q = Number(qty[i]), p = Number(String(price[i] ?? "").replace(/[$,\s]/g, ""));
    if (!desc[i] || desc[i].length > 200) return { error: "Each item needs a description (up to 200 letters)." };
    if (!Number.isInteger(q) || q < 1 || q > 9999) return { error: "Each quantity must be a whole number from 1 to 9999." };
    if (!Number.isFinite(p) || p < 0 || p > 100000) return { error: "Each price must be between $0 and $100,000." };
    items.push({ description: desc[i], quantity: q, unit_price_cents: Math.round(p * 100), package_id: UUID.test(pkg[i] ?? "") ? pkg[i] : null });
  }
  if (items.length === 0) return { error: "Add at least one item." };
  const discount = Number(str(f, "discount").replace(/[$,\s]/g, "") || "0");
  if (!Number.isFinite(discount) || discount < 0 || discount > 100000) return { error: "The discount must be between $0 and $100,000." };
  const { data, error } = await db.rpc("create_invoice", {
    p_workspace: w.id, p_contact: customer, p_items: items, p_due: due || null, p_notes: str(f, "notes").slice(0, 500),
    p_reference: str(f, "reference").slice(0, 100), p_address: str(f, "address").slice(0, 300), p_discount_cents: Math.round(discount * 100),
  });
  if (error || !data) return { error: (error?.hint && WHY[error.hint]) || "Something went wrong. Please try again." };
  redirect(`/dashboard/invoices/${data}?m=made`);
}

// Invoices for a month (the To invoice tab): one invoice for each ticked customer. Everything is worked out again here; what the page sends only says who, how much, and
// what it showed. Anyone billed or changed in the meantime is skipped, so pressing it again after a problem never bills twice.
export async function billMonth(_: InvoiceState, f: FormData): Promise<InvoiceState> {
  const { w, db } = await manager();
  const month = str(f, "month"), due = str(f, "due");
  if (!isMonth(month)) return { error: "Choose a month." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || due < ymdIn(w.timezone, new Date())) return { error: "Choose a due date, today or later." };
  let asked: { contact: string; amount: number; total: number; count: number }[];
  try { asked = JSON.parse(str(f, "rows")); } catch { asked = []; }
  if (!Array.isArray(asked) || !asked.length || asked.length > 500 || asked.some((a) => !a || !UUID.test(a.contact) || !Number.isInteger(a.amount) || a.amount < 1 || a.amount > 10000000)) return { error: "Check the amounts, then try again." };
  const v = vocab(w);
  const now = await loadMonth(db, w, month, { session: v.session.toLowerCase(), sessions: v.sessions.toLowerCase() }).catch(() => null);
  if (!now) return { error: "The month didn't load, so nothing was created. Try again." };
  if (now.auto) return { error: "Each booking already gets its own invoice. Turn that off first." };
  let made = 0, missed = 0;
  for (const a of new Map(asked.map((x) => [x.contact, x])).values()) {
    const r = now.rows.find((x) => x.contact === a.contact);
    if (!r || r.billed || r.total !== a.total || r.count !== a.count) { missed++; continue; }
    // somebody else may be pressing this too: look just before each one, and once more after it
    const bills = () => db.from("invoices").select("id").eq("workspace_id", w.id).eq("contact_id", r.contact).eq("reference", monthRef(month)).neq("status", "void").order("seq").limit(1);
    const before = await bills();
    if (before.error || before.data.length) { missed++; continue; }
    const { data: mine, error } = await db.rpc("create_invoice", {
      p_workspace: w.id, p_contact: r.contact, p_due: due, p_reference: monthRef(month),
      p_items: itemsFor(r, a.amount, month, v.sessions).map((x) => ({ description: x.description, quantity: x.quantity, unit_price_cents: x.cents, package_id: null })),
    });
    if (error || !mine) { missed++; continue; }
    // the database makes a business's invoices one at a time, in number order, so of two made together the later one always sees the earlier one here
    const after = await bills();
    if (after.data?.length && after.data[0].id !== mine) { await db.rpc("set_invoice_status", { p_invoice: mine, p_status: "void" }); missed++; } else made++;
  }
  // all made: show them in the list, ready to send. Some left: back to the ones that still need a look
  redirect(`/dashboard/invoices?tab=${missed ? `todo&month=${month}` : "unpaid"}&m=billed_${made}_${missed}`);
}

export async function setInvoiceStatus(f: FormData) {
  const { db } = await manager();
  const id = str(f, "id"), status = str(f, "status");
  if (!UUID.test(id) || !["unpaid", "void"].includes(status)) redirect("/dashboard/invoices");
  const { error } = await db.rpc("set_invoice_status", { p_invoice: id, p_status: status });
  redirect(`/dashboard/invoices/${id}?m=${error ? (error.hint && WHY[error.hint] ? error.hint : "failed") : status}`);
}

// Records a payment of the amount typed (blank = the whole balance); a smaller amount makes the invoice partly paid.
// A mistake is sent back to the form, so nothing typed is lost.
export async function recordPayment(f: FormData): Promise<Mistake> {
  const { w, db } = await manager();
  const id = str(f, "id"), paidOn = str(f, "paid_on");
  const wrong = (code: string) => ({ error: (FLASH[code] ?? FLASH.failed)[0] });
  if (!UUID.test(id)) redirect("/dashboard/invoices");
  if (paidOn && !/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) return wrong("paid_on");
  let amount: number | null = null;
  if (str(f, "amount")) {
    const a = Number(str(f, "amount").replace(/[$,\s]/g, ""));
    if (!Number.isFinite(a) || a <= 0 || a > 100000000) return wrong("amount");
    amount = Math.round(a * 100);
  }
  // Optional proof files (photos, screenshots or PDFs; up to 5) are stored first in the private bucket, then the payment points at them. The database checks the paths.
  const files = f.getAll("proof").filter((x): x is File => x instanceof File && x.size > 0);
  if (files.length > 5) return wrong("proof_many");
  if (files.some((x) => !PROOF_TYPES[x.type])) return wrong("proof_type");
  if (files.some((x) => x.size > 5 * 1024 * 1024)) return wrong("proof_big");
  const proofs: { path: string; name: string }[] = [], store = db.storage.from("payment-proofs");
  const undo = async () => { if (proofs.length) await store.remove(proofs.map((p) => p.path)); }; // nothing was recorded, so the unused uploads are cleaned up
  for (const file of files) {
    const ext = PROOF_TYPES[file.type], path = `${w.id}/${id}/${randomUUID()}.${ext}`;
    const put = await store.upload(path, file, { contentType: file.type, upsert: false });
    if (put.error) { await undo(); return wrong("proof_failed"); }
    proofs.push({ path, name: `${file.name.replace(/\.[^.]*$/, "").replace(/[^A-Za-z0-9 _-]/g, "").trim().slice(0, 60) || "proof"}.${ext}` });
  }
  const { error } = await db.rpc("record_payment", { p_invoice: id, p_amount_cents: amount, p_method: str(f, "method") || null, p_paid_on: paidOn || null, p_reference: str(f, "reference"), p_proofs: proofs });
  if (error) { await undo(); return wrong(error.hint ?? ""); }
  const { data } = await db.from("invoices").select("status").eq("id", id).maybeSingle();
  redirect(`/dashboard/invoices/${id}?m=${data?.status === "paid" ? "paid" : "part"}`);
}

// Split an invoice into equal monthly payments (2 to 24), or remove the plan (1). Only before the first payment; the database enforces it.
export async function setInvoicePlan(f: FormData) {
  const { db } = await manager();
  const id = str(f, "id"), months = Number(str(f, "months")), first = str(f, "first_due");
  if (!UUID.test(id)) redirect("/dashboard/invoices");
  if (!Number.isInteger(months) || months < 1 || months > 24) redirect(`/dashboard/invoices/${id}?m=months`);
  if (first && !/^\d{4}-\d{2}-\d{2}$/.test(first)) redirect(`/dashboard/invoices/${id}?m=first_due`);
  const { error } = await db.rpc("set_invoice_plan", { p_invoice: id, p_months: months, p_first_due: first || null });
  redirect(`/dashboard/invoices/${id}?m=${error ? (error.hint && WHY[error.hint] ? error.hint : "failed") : months === 1 ? "plan_removed" : "plan"}`);
}

// Undo one payment (a mistake). It stays in the history, marked reversed.
export async function reversePayment(f: FormData) {
  const { db } = await manager();
  const invoice = str(f, "invoice"), payment = str(f, "payment"), reason = str(f, "reason"), note = str(f, "note").slice(0, 200);
  if (!UUID.test(invoice) || !UUID.test(payment)) redirect("/dashboard/invoices");
  const { error } = await db.rpc("reverse_payment", { p_payment: payment, p_reason: reason || null, p_note: note });
  redirect(`/dashboard/invoices/${invoice}?m=${error ? (error.hint && WHY[error.hint] ? error.hint : "failed") : "undone"}`);
}

// Money given back to the customer. Its own entry on the invoice; the payment it relates to is never changed. Can also take back lessons not yet used.
export async function recordRefund(f: FormData) {
  const { db } = await manager();
  const invoice = str(f, "invoice"), method = str(f, "method"), reason = str(f, "reason"), on = str(f, "refunded_on");
  if (!UUID.test(invoice)) redirect("/dashboard/invoices");
  const typed = Number(str(f, "amount").replace(/[$,\s]/g, ""));
  if (!Number.isFinite(typed) || typed <= 0 || typed > 100000000) redirect(`/dashboard/invoices/${invoice}?m=refund_amount`);
  const amount = Math.round(typed * 100);
  if (on && !/^\d{4}-\d{2}-\d{2}$/.test(on)) redirect(`/dashboard/invoices/${invoice}?m=paid_on`);
  const { error } = await db.rpc("record_refund", { p_invoice: invoice, p_amount_cents: amount, p_method: method || null, p_refunded_on: on || null, p_reason: reason || null,
    p_note: str(f, "note").slice(0, 200), p_reference: str(f, "reference").slice(0, 100), p_remove_credits: f.get("remove_credits") === "on" });
  redirect(`/dashboard/invoices/${invoice}?m=${error ? (error.hint && WHY[error.hint] ? error.hint : "failed") : "refunded"}`);
}

// A refund entered by mistake: it stays in the history marked reversed, with a note; lessons it took back are put back.
export async function reverseRefund(f: FormData) {
  const { db } = await manager();
  const invoice = str(f, "invoice"), refund = str(f, "refund");
  if (!UUID.test(invoice) || !UUID.test(refund)) redirect("/dashboard/invoices");
  const { error } = await db.rpc("reverse_refund", { p_refund: refund, p_note: str(f, "note").slice(0, 200) });
  redirect(`/dashboard/invoices/${invoice}?m=${error ? (error.hint && WHY[error.hint] ? error.hint : "failed") : "refund_undone"}`);
}

// Where to pay and a closing line, printed on every invoice. They live in workspaces.settings, next to keys this page doesn't own.
export async function saveInvoiceDetails(f: FormData) {
  const { w, db } = await manager();
  const paynow = str(f, "paynow").slice(0, 400), note = str(f, "note").slice(0, 300), terms = str(f, "terms").slice(0, 600);
  const uen = str(f, "uen").slice(0, 30), email = str(f, "email").slice(0, 120), payId = str(f, "paynow_id").slice(0, 30);
  if (payId && !paynowProxy(payId)) redirect("/dashboard/invoices?tab=details&m=payid");
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) redirect("/dashboard/invoices?tab=details&m=email");
  const { data: cur } = await db.from("workspaces").select("settings").eq("id", w.id).single();
  // Invoicing each booking applies only to bookings made after it was turned on, so remember when that was (kept while it stays on).
  const was = ((cur?.settings as { invoice?: { auto_booking?: boolean; auto_booking_since?: string } } | null)?.invoice) ?? {};
  const autoBooking = f.get("auto_booking") === "on";
  const since = autoBooking ? (was.auto_booking && was.auto_booking_since ? was.auto_booking_since : new Date().toISOString()) : "";
  const settings = { ...((cur?.settings as object) ?? {}), invoice: { paynow, note, terms, uen, email, paynow_id: payId ? paynowProxy(payId)!.value : "", auto_send: f.get("auto_send") === "on", auto_booking: autoBooking, auto_booking_since: since } };
  const { data, error } = await db.from("workspaces").update({ settings }).eq("id", w.id).select("id");
  redirect(`/dashboard/invoices?tab=details&m=${error || !data?.length ? "failed" : "saved"}`);
}

// Packages: what the business sells as a bundle of lessons, appointments or sessions. Hidden instead of deleted, so old invoices keep making sense.
export async function addPackage(f: FormData) {
  const { w, db } = await manager();
  const name = str(f, "name").slice(0, 80), sessions = Number(str(f, "sessions")), price = Number(str(f, "price").replace(/[$,\s]/g, ""));
  if (!name || !Number.isInteger(sessions) || sessions < 1 || sessions > 200 || !Number.isFinite(price) || price < 0 || price > 100000) redirect("/dashboard/invoices?tab=packages&m=pkgbad");
  const { error } = await db.from("packages").insert({ workspace_id: w.id, name, sessions, price_cents: Math.round(price * 100) });
  redirect(`/dashboard/invoices?tab=packages&m=${error ? (error.code === "23505" ? "pkgdup" : "failed") : "pkgadded"}`);
}

export async function setPackageActive(f: FormData) {
  const { w, db } = await manager();
  const id = str(f, "id");
  if (!UUID.test(id)) redirect("/dashboard/invoices?tab=packages");
  const { error } = await db.from("packages").update({ active: str(f, "active") === "1" }).eq("id", id).eq("workspace_id", w.id);
  redirect(`/dashboard/invoices?tab=packages&m=${error ? "failed" : "pkgsaved"}`);
}

// Queue the invoice for the chat bot, which sends the customer their private link. Nothing is sent from here.
export async function sendInvoiceToChat(f: FormData) {
  const { db } = await manager();
  const id = str(f, "id");
  if (!UUID.test(id)) redirect("/dashboard/invoices");
  const { error } = await db.rpc("request_invoice_send", { p_invoice: id });
  redirect(`/dashboard/invoices/${id}?m=${error ? (error.hint && WHY[error.hint] ? error.hint : "failed") : "send_queued"}`);
}

// Switch the customer's current link off and make a new one (for a link that went to the wrong person).
export async function replaceInvoiceLink(f: FormData) {
  const { db } = await manager();
  const id = str(f, "id");
  if (!UUID.test(id)) redirect("/dashboard/invoices");
  const { error } = await db.rpc("regenerate_invoice_link", { p_invoice: id });
  redirect(`/dashboard/invoices/${id}?m=${error ? (error.hint && WHY[error.hint] ? error.hint : "failed") : "link_replaced"}`);
}
