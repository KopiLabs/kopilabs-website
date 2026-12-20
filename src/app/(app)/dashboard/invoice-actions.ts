"use server";
// Invoices: owner and admin only. The database numbers each invoice, works out the total and decides who may do what;
// this file only checks what was typed. No GST (the business is not registered). Nothing is sent to anyone.
import { redirect } from "next/navigation";
import { getHub } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";

export type InvoiceState = { error?: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const WHY: Record<string, string> = {
  not_allowed: "Only the owner and admin can do this.", items: "Check the items: each needs a description, a quantity and a price.",
  customer: "Choose a customer.", due: "The due date cannot be in the past.", status: "That change is not allowed.",
  discount: "The discount cannot be more than the items.", method: "Choose how it was paid.", paid_on: "The payment date must be between the invoice date and today.",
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
  const desc = f.getAll("description").map((x) => String(x).trim()), qty = f.getAll("quantity").map(String), price = f.getAll("price").map(String);
  const items = [];
  for (let i = 0; i < desc.length; i++) {
    if (!desc[i] && !String(price[i] ?? "").trim()) continue; // an empty row is ignored
    const q = Number(qty[i]), p = Number(String(price[i] ?? "").replace(/[$,\s]/g, ""));
    if (!desc[i] || desc[i].length > 200) return { error: "Each item needs a description (up to 200 letters)." };
    if (!Number.isInteger(q) || q < 1 || q > 9999) return { error: "Each quantity must be a whole number from 1 to 9999." };
    if (!Number.isFinite(p) || p < 0 || p > 100000) return { error: "Each price must be between $0 and $100,000." };
    items.push({ description: desc[i], quantity: q, unit_price_cents: Math.round(p * 100) });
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

export async function setInvoiceStatus(f: FormData) {
  const { db } = await manager();
  const id = str(f, "id"), status = str(f, "status");
  if (!UUID.test(id) || !["paid", "unpaid", "void"].includes(status)) redirect("/dashboard/invoices");
  const paidOn = str(f, "paid_on");
  if (paidOn && !/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) redirect(`/dashboard/invoices/${id}?m=paid_on`);
  const { error } = await db.rpc("set_invoice_status", { p_invoice: id, p_status: status, p_method: str(f, "method") || null, p_paid_on: paidOn || null });
  redirect(`/dashboard/invoices/${id}?m=${error ? (error.hint && WHY[error.hint] ? error.hint : "failed") : status}`);
}

// Where to pay and a closing line, printed on every invoice. They live in workspaces.settings, next to keys this page doesn't own.
export async function saveInvoiceDetails(f: FormData) {
  const { w, db } = await manager();
  const paynow = str(f, "paynow").slice(0, 400), note = str(f, "note").slice(0, 300), terms = str(f, "terms").slice(0, 600);
  const uen = str(f, "uen").slice(0, 30), email = str(f, "email").slice(0, 120);
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) redirect("/dashboard/invoices?m=email");
  const { data: cur } = await db.from("workspaces").select("settings").eq("id", w.id).single();
  const settings = { ...((cur?.settings as object) ?? {}), invoice: { paynow, note, terms, uen, email } };
  const { data, error } = await db.from("workspaces").update({ settings }).eq("id", w.id).select("id");
  redirect(`/dashboard/invoices?m=${error || !data?.length ? "failed" : "saved"}`);
}
