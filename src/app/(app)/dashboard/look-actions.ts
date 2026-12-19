"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { HEX, THEMES, readLook } from "@/lib/calendar-look";
import { getHub } from "@/lib/hub";
import { supabaseServer } from "@/lib/supabase";

// The dashboard's theme, for the whole business. Owner only (the database says so too). Each button sends only what it changes;
// the other settings on the business are kept as they are.
export async function saveLook(f: FormData) {
  const hub = await getHub();
  const back = (m?: string) => redirect(`/dashboard/settings?s=theme${m ? `&m=${m}` : ""}`);
  if (!hub.workspace || hub.role !== "owner") return back("owner");
  const supabase = await supabaseServer();
  const { data: cur, error: e1 } = await supabase.from("workspaces").select("settings").eq("id", hub.workspace.id).single();
  if (e1) return back("failed");
  const settings = cur.settings as Record<string, unknown>, look = readLook(settings.calendar_look);
  const theme = String(f.get("theme") ?? ""), color = String(f.get("color") ?? "");
  if (theme === "own" && HEX.test(color)) Object.assign(look, { theme, color: color.toLowerCase() });
  else if (Object.hasOwn(THEMES, theme)) Object.assign(look, { theme });
  if (f.has("blocks")) look.blocks = f.get("blocks") === "solid" ? "solid" : "soft";
  if (f.has("pattern")) look.pattern = f.get("pattern") === "on";
  const { data, error } = await supabase.from("workspaces").update({ settings: { ...settings, calendar_look: look } }).eq("id", hub.workspace.id).select("id");
  if (error || !data?.length) return back("failed");
  revalidatePath("/dashboard", "layout"); // every page wears the theme
}
