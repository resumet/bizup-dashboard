export const sizes = [
  "12",
  "14",
  "16",
  "18",
  "20",
  "24",
  "28",
  "32",
  "40",
  "48",
].map((n) => n + "px");
export const heights = ["1.2", "1.5", "1.8", "2"];

// Imported documents can use fractional point sizes and percentage or pixel line heights.
export function isDocumentFontSize(value: unknown): value is string {
  return typeof value === "string" && /^\d{1,2}(?:\.\d{1,2})?(?:pt|px)$/.test(value);
}

export function isDocumentLineHeight(value: unknown): value is string {
  return typeof value === "string" &&
    (heights.includes(value) || /^\d{1,3}(?:\.\d{1,2})?(?:%|px)$/.test(value));
}
