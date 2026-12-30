import { toKoreaDate } from "./schedule";

function validDay(day: unknown): day is string {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const d = new Date(day);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

export function scheduledPaymentMonth(end: string) {
  if (!validDay(end)) return "";
  const date = new Date(end);
  date.setUTCMonth(date.getUTCMonth() + 1, 1);
  return date.toISOString().slice(0, 7);
}

export function estimatedPaidEnd(start: string) {
  if (!validDay(start)) return "";
  const day = new Date(start);
  day.setUTCDate(day.getUTCDate() + 42);
  return day.toISOString().slice(0, 10);
}

export function paidPeriod(sessions: unknown, plannedStart: string | null) {
  const dates = (Array.isArray(sessions) ? sessions : [])
    .filter((row) => row && row.kind !== "class" && validDay(row.date))
    .map((row): string => row.date)
    .sort();
  const start = dates[0] ?? toKoreaDate(plannedStart ?? "");
  const end = dates.at(-1) ?? estimatedPaidEnd(start);
  return {
    start,
    end,
    estimated: !dates.length && !!end,
    fromCurriculum: !!dates.length,
  };
}
