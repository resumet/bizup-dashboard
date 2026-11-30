export function courseWebinarDateInKorea(value: string | null | undefined) {
  const raw = value?.trim() ?? "";
  if (!raw) return "";
  if (/^\d{4}-\d{2}-\d{2}$/u.test(raw)) return raw;
  const parsed = new Date(raw);
  if (!Number.isFinite(parsed.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(parsed);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function isPaymentBeforeWebinar(paymentDate: string | null | undefined, webinarDate: string | null | undefined) {
  return Boolean(paymentDate && webinarDate && paymentDate < webinarDate);
}

// Split payments retain the component status labels and sum their amounts.
export function rosterPaymentState(status: string, paid: number, refunded: number) {
  const parts = status.normalize("NFKC").replace(/\s/gu, "").split("/");
  if (parts.some(part => /환불(?:대기|요청|신청|취소)/u.test(part))) return null;
  if (paid > 0 && refunded >= paid) return "refunded";
  const full = parts.some(part => ["환불", "환불완료", "전액환불"].includes(part));
  if (paid > refunded && (parts.includes("부분환불")
    || (parts.includes("결제완료") && refunded > 0))) return "partial";
  if (full) return "refunded";
  return parts.length === 1 && parts[0] === "결제완료" ? "paid" : null;
}
