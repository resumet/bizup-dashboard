import type { Settings } from "./model";

export const defaultColors = { highlight_color: "#ffd09a", button_color: "#d6f25b" };
export const hexPattern = /^#[a-f0-9]{6}$/i;

export function emailColors(settings: Settings) {
  return {
    highlight_color: colorHex(settings.highlight_color)?.toLowerCase() ?? defaultColors.highlight_color,
    button_color: colorHex(settings.button_color)?.toLowerCase() ?? defaultColors.button_color,
  };
}

export function highlightStyle(color: string, solid = false) {
  const dark = contrast(color) === "#ffffff";
  if (solid || dark) return { backgroundColor: color, color: dark ? "#ffffff" : "#142238" };
  return {
    color: "#142238",
    backgroundImage: `linear-gradient(transparent 58%, ${color} 58%)`,
    boxShadow: `inset 0 -0.42em ${color}`,
  };
}

export function contrast(hex:string) {
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  return r*299+g*587+b*114 >= 150000 ? "#101e39" : "#ffffff";
}
export const colorHex = (input:unknown) => typeof input==="string" && hexPattern.test(input) ? input : undefined;
