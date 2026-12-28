export function refundDate(values: unknown): string | null {
  if (!values || typeof values !== "object") return null;
  const value = (values as Record<string, unknown>).refundedAt;
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function formatRefundDate(values: unknown) {
  const value = refundDate(values);
  if (!value) return "-";
  if (/^\d{4}-\d{2}-\d{2}$/u.test(value)) return value;
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.getTime()) ? "-" : timestamp.toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
}

export const refundFractionPattern = /^(?:1\/3|2\/3|(?:100(?:\.0{1,2})?|(?:0|[1-9]\d?)(?:\.\d{1,2})?)%)$/u;

export function refundFraction(values: unknown): string | null {
  if (!values || typeof values !== "object") return null;
  const value = (values as Record<string, unknown>).refundFraction;
  return typeof value === "string" && refundFractionPattern.test(value) ? value : null;
}

export function refundAmount(values: unknown): number | null {
  if (!values || typeof values !== "object") return null;
  const value = (values as Record<string, unknown>).refundAmount;
  if (typeof value !== "string" && typeof value !== "number") return null;
  if (!/^\d{1,13}(?:\.\d{1,2})?$/u.test(String(value))) return null;
  return Number(value);
}
