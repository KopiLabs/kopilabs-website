// How a business's dashboard looks: one theme for every page (or its own colour), soft or filled lesson blocks, and the Kopi Labs tile pattern.
// Saved in workspaces.settings.calendar_look by the owner; everyone in the business sees the same one.
import type { CSSProperties } from "react";

export const THEMES = {
  kopi: { name: "Kopi", band: "#80573c", tint: "#f9f1e1", line: "#e8d9bd", accent: "#c9432a" }, // the default: coffee with milk
  kopio: { name: "Kopi O", band: "#2a1a12", tint: "#f6efe4", line: "#e2d5c0", accent: "#c9432a" },
  teh: { name: "Teh tarik", band: "#b4591f", tint: "#fdf0e3", line: "#f0d5ba" },
  peranakan: { name: "Peranakan", band: "#23706b", tint: "#e6f2f1", line: "#c6dfdc" },
  pandan: { name: "Pandan", band: "#41692f", tint: "#ecf3e3", line: "#d0dfc1" },
  bandung: { name: "Bandung", band: "#ad3d66", tint: "#fcebf1", line: "#f0cfdb" },
  bluepea: { name: "Blue pea", band: "#3c4a94", tint: "#eaedf8", line: "#cfd5ec" },
  plain: { name: "Plain", band: "#ffffff", tint: "#ffffff", line: "#ece7e1", accent: "#c9432a" },
} as const;
export type Theme = keyof typeof THEMES | "own";
export type Look = { theme: Theme; blocks: "soft" | "solid"; pattern: boolean; color: string };
export const HEX = /^#[0-9a-f]{6}$/i;

// Whatever is saved, always give back something that can be drawn.
export function readLook(raw: unknown): Look {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const color = typeof r.color === "string" && HEX.test(r.color) ? r.color.toLowerCase() : "#7a4a2b";
  const theme = typeof r.theme === "string" && (r.theme === "own" || Object.hasOwn(THEMES, r.theme)) ? (r.theme as Theme) : "kopi";
  return { theme, blocks: r.blocks === "soft" ? "soft" : "solid", pattern: r.pattern !== false, color };
}

// black or white, whichever is easier to read on this colour
export function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#000000" : "#ffffff";
}

// The colours as CSS variables, for app.css to use.
export function lookVars(look: Pick<Look, "theme" | "color">): CSSProperties {
  const t: { band: string; tint: string; line: string; accent?: string } = look.theme === "own"
    ? { band: look.color, tint: `color-mix(in srgb, ${look.color} 10%, white)`, line: `color-mix(in srgb, ${look.color} 24%, white)` }
    : THEMES[look.theme];
  const accent = t.accent ?? t.band;
  const on = look.theme === "plain" ? "#1c1714" : inkOn(t.band);
  // the header's buttons step away from the words' colour, so the words on them stand out more than on the header itself
  const button = `color-mix(in srgb, ${on === "#ffffff" ? "black" : "white"} 32%, ${t.band})`;
  // lines and bars drawn on white: a pale colour is darkened so it still shows
  const mark = look.theme === "plain" ? "var(--teal)" : on === "#ffffff" ? t.band : `color-mix(in srgb, black 40%, ${t.band})`;
  return { "--c-mark": mark, "--c-band": t.band, "--c-on": on, "--c-btn": button, "--c-tint": t.tint, "--c-line": t.line, "--c-acc": accent, "--c-acc-on": inkOn(accent) } as CSSProperties;
}
