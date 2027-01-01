/**
 * Colours of the 3D figures. Materials cannot read CSS variables, so these
 * repeat the values of `[data-design="2"]` in globals.css: change both.
 */
export const PALETTE = {
  aqua: "#12c4f2",
  aquaDeep: "#0697e0",
  sun: "#ffc400",
  flamingo: "#ff4a8d",
  cobalt: "#2c34f5",
  navy: "#10124a",
  leaf: "#14bd78",
  white: "#ffffff",
  deck: "#fff4ea",
  skin: "#f3a679",
  granted: "#0fa958",
  denied: "#e0162f",
  asphalt: "#565b8f",
} as const;

export type PaletteColor = (typeof PALETTE)[keyof typeof PALETTE];
