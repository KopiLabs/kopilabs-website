"use server";
import { revalidatePath } from "next/cache";
import { getHub } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";
import { layoutKey, packToday, readToday, setupKey } from "@/lib/today";

// Keeps someone's own Today page with their login. null = back to the standard page.
export async function saveToday(raw: { f: string[]; w: string[] } | null): Promise<{ ok: boolean }> {
  const hub = await getHub();
  if (!hub.workspace) return { ok: false };
  const { error } = await (await supabaseServer()).auth.updateUser({ data: { [layoutKey(hub.workspace.id)]: raw && packToday(readToday(raw, hub.role)) } });
  if (!error) revalidatePath("/dashboard");
  return { ok: !error };
}

// Puts the setup list away on Today, for this person and this business. Settings still shows what is left.
export async function hideSetup() {
  const hub = await getHub();
  if (!hub.workspace) return;
  await (await supabaseServer()).auth.updateUser({ data: { [setupKey(hub.workspace.id)]: "off" } });
  revalidatePath("/dashboard");
}
