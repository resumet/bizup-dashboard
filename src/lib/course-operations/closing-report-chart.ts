import { toKoreaDate } from "./schedule";
import { parseDateOnly } from "./webinar-proximity";

const DAY_MS = 86_400_000;

type ApplicationDay = { day: string; count: number };

export function closingReportChartDays(days: readonly ApplicationDay[], webinarAt: string | null) {
  const webinarDay = webinarAt && parseDateOnly(toKoreaDate(webinarAt));
  if (!webinarDay) return null;

  // Do arithmetic on calendar days after converting the webinar timestamp to Korean time.
  const webinar = webinarDay.getTime();
  const earliest = webinar - 24 * DAY_MS;
  const end = webinar + 2 * DAY_MS;
  const counts = new Map<number, number>();
  let peak = 0;
  for (const { day, count } of days) {
    const date = parseDateOnly(day)?.getTime();
    if (date === undefined || date < earliest || date > end || count <= 0) continue;
    counts.set(date, count);
    peak = Math.max(peak, count);
  }
  if (!counts.size) return [];

  const series = [];
  for (let date = earliest; date <= end; date += DAY_MS) {
    const count = counts.get(date) ?? 0;
    series.push({
      day: new Date(date).toISOString().slice(0, 10),
      offset: (date - webinar) / DAY_MS,
      count,
      isPeak: count === peak,
    });
  }
  return series;
}

export function relativeApplicationDayLabel(offset: number) {
  if (offset === 0) return "당일";
  return `${offset > 0 ? "+" : ""}${Math.abs(offset)}D`;
}
