// What a customer sees through their private invoice link. Server only. The long random code in the link is the only key, so this reads with the
// service role (the database function says which invoice a live code belongs to) and then uses the same loader as the dashboard, so the page and the PDF match.
import { createClient } from "@supabase/supabase-js";
import { rpc } from "./db";
import { loadDoc, type DocData } from "./invoice-data";

export const LINK_CODE = /^[0-9a-f]{64}$/;

export async function publicDocs(code: string): Promise<{ invoice: DocData; receipt: DocData | null } | null> {
  if (!LINK_CODE.test(code)) return null;
  const rows = await rpc<{ workspace_id: string; invoice_id: string; live: boolean }[]>("invoice_link_lookup", { p_token: code });
  const hit = rows[0];
  if (!hit || !hit.live) return null; // unknown and switched-off codes look the same
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  const db = createClient(url, key, { auth: { persistSession: false } });
  const invoice = await loadDoc(db, hit.workspace_id, hit.invoice_id, "invoice");
  if (!invoice || invoice.status === "void") return null;
  return { invoice, receipt: await loadDoc(db, hit.workspace_id, hit.invoice_id, "receipt") };
}

// The web address links are built on. Set PUBLIC_BASE_URL to the business's permanent address once there is one, so links already sent never change.
export function linkBase(host: string | null): string {
  const set = process.env.PUBLIC_BASE_URL?.replace(/\/+$/, "");
  return set || `${host?.startsWith("localhost") ? "http" : "https"}://${host ?? "localhost"}`;
}
