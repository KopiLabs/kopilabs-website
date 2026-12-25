// How a business's booking page (/<slug>) is drawn. The owner picks one in Settings > Business; the colours come from the theme.
// Saved in workspaces.settings.shopfront. The drawings are in src/app/(public)/[slug]/Shopfront.tsx.
export const SHOPFRONTS = {
  simple: { name: "Simple", line: "An awning, your sign and a menu." },
  shophouse: { name: "Shophouse", line: "Tap a door to book." },
  window: { name: "Lit window", line: "A shop glowing at night." },
  stall: { name: "Hawker stall", line: "A lightbox sign and a menu." },
} as const;
export type ShopfrontId = keyof typeof SHOPFRONTS;
// Whatever is saved, always give back one that can be drawn.
export const readShopfront = (raw: unknown): ShopfrontId => (typeof raw === "string" && Object.hasOwn(SHOPFRONTS, raw) ? (raw as ShopfrontId) : "simple");

export type ShopService = { name: string; price_cents: number; duration_min: number };
export type Shop = {
  name: string; kind: string; address: string; hours: string; phone: string; look: unknown; shopfront: ShopfrontId;
  services: ShopService[]; telegram: string | null; whatsapp: string | null;
};
