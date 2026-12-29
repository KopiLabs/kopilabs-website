// A business's own logo. The file is in the public storage "business-logos" and workspaces.branding.logo says which one is in use
// (supabase/migrations/20261231100000_business_logo.sql). Server only.
export const LOGOS = "business-logos", LOGO_MAX = 2 * 1024 * 1024;
const FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/;

// The address to show, or null for the initials. The owner can write anything in branding, so only a file in this business's own folder counts.
export function logoUrl(workspace: string, branding: unknown): string | null {
  const path = branding && typeof branding === "object" ? (branding as Record<string, unknown>).logo : null;
  if (typeof path !== "string" || !path.startsWith(`${workspace}/`) || !FILE.test(path.slice(workspace.length + 1)) || !process.env.SUPABASE_URL) return null;
  return `${process.env.SUPABASE_URL}/storage/v1/object/public/${LOGOS}/${path}`;
}

// What the file really is, from its first bytes: its name and the type the browser claims can be wrong.
export function logoType(b: Uint8Array): { ext: "png" | "jpg" | "webp"; type: string } | null {
  const at = (i: number, ...want: number[]) => want.every((x, k) => b[i + k] === x);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { ext: "png", type: "image/png" };
  if (at(0, 0xff, 0xd8, 0xff)) return { ext: "jpg", type: "image/jpeg" };
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return { ext: "webp", type: "image/webp" };
  return null;
}
