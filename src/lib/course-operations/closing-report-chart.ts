import { toKoreaDate } from "./schedule";
import { parseDateOnly } from "./webinar-proximity";

const DAY_MS = 86_400_000;

type ApplicationDay = { day: string; count: number };

export function closingReportChartDays(days: readonly ApplicationDay[], webinarAt: string | null) {
  const webinarDay = webinarAt && parseDateOnly(toKoreaDate(webinarAt));
  if (!webinarDay) return null;

  // Do arithmetic on calendar days after converting the webinar timestamp to Korean time.
  const webinar = webinarDay.getTime();
  const end = webinar + 2 * DAY_MS;
  const counts = new Map<number, number>();
  let start = Infinity;
  for (const { day, count } of days) {
    const date = parseDateOnly(day)?.getTime();
    if (date === undefined || date > end || count <= 0) continue;
    counts.set(date, count);
    start = Math.min(start, date);
  }

  const series = [];
  for (let date = start; date <= end; date += DAY_MS) {
    series.push({
      day: new Date(date).toISOString().slice(0, 10),
      offset: (date - webinar) / DAY_MS,
      count: counts.get(date) ?? 0,
    });
  }
  return series;
}

export function relativeApplicationDayLabel(offset: number) {
  if (offset === 0) return "당일";
  return `${Math.abs(offset).toLocaleString("ko-KR")}일 ${offset < 0 ? "전" : "후"}`;
}
