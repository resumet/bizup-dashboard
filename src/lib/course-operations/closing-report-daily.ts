import { parseDateOnly } from "./webinar-proximity";

type Counts = { applicants: number; payers: number; revenue: number };
export type DailySpend = { metric_date: string; google_spend: number; meta_spend: number };

export function summarizeDailyChannels(
  applications: { day: string; channel: string }[],
  payments: { payer: string | null; revenue: number }[],
  applicationByPayer: ReadonlyMap<string, { day: string; channel: string }>,
) {
  const days = new Map<string, Map<string, Counts>>();
  function counts(day: string, channel: string) {
    const channels = days.get(day) ?? new Map<string, Counts>();
    days.set(day, channels);
    const current = channels.get(channel) ?? { applicants: 0, payers: 0, revenue: 0 };
    channels.set(channel, current);
    return current;
  }
  for (const { day, channel } of applications) counts(day, channel).applicants++;
  const seen = new Set<string>();
  for (const { payer, revenue } of payments) {
    const application = payer ? applicationByPayer.get(payer) : undefined;
    const current = counts(application?.day ?? "", application?.channel ?? "UTM 미확인");
    current.revenue += revenue;
    if (!payer || !seen.has(payer)) current.payers++;
    if (payer) seen.add(payer);
  }
  return days;
}

export function calendarDays(start: string, end: string) {
  const days: string[] = [];
  for (let ms = Date.parse(start); ms <= Date.parse(end); ms += 86_400_000) {
    days.push(new Date(ms).toISOString().slice(0, 10));
  }
  return days;
}

export function firstPayerMetrics(dailyChannels: ReadonlyMap<string, Map<string, Counts>>, webinarDay: string,
  ads: { start: string; rows: DailySpend[] } | null) {
  if (!ads || !parseDateOnly(ads.start)) return null;
  const days = Array.from(dailyChannels.keys()).filter(day => day >= ads.start).sort();
  const firstDay = days.find(day => Array.from(dailyChannels.get(day)!.values()).some(counts => counts.payers > 0));
  const spend = new Map(ads.rows.map(row => [row.metric_date, row]));
  function channelCost(channel: string, field: "meta_spend" | "google_spend") {
    const day = days.find(date => (dailyChannels.get(date)?.get(channel)?.payers ?? 0) > 0);
    if (!day || !ads) return { day, cost: null };
    let cost = 0;
    for (const date of calendarDays(ads.start, day)) {
      const row = spend.get(date);
      if (!row || row[field] == null) return { day, cost: null };
      cost += Number(row[field]);
    }
    return { day, cost };
  }
  return { firstDay, offset: firstDay && webinarDay ? (Date.parse(firstDay) - Date.parse(webinarDay)) / 86_400_000 : null,
    meta: channelCost("메타", "meta_spend"), google: channelCost("구글", "google_spend") };
}

export function campaignPeriods(dates: string[], splitDay: number, dailyChannels: ReadonlyMap<string, Map<string, Counts>>, spend: ReadonlyMap<string, DailySpend>) {
  return [dates.slice(0, splitDay), dates.slice(splitDay)].filter(range => range.length).map(range => {
    const result = { dayCount: range.length, start: range[0], end: range[range.length - 1], channels: new Map<string, Counts>(),
      applicants: 0, payers: 0, revenue: 0, hasSpend: false, meta: 0, google: 0 };
    for (const day of range) {
      for (const [channel, counts] of dailyChannels.get(day) ?? []) {
        const subtotal = result.channels.get(channel) ?? { applicants: 0, payers: 0, revenue: 0 };
        subtotal.applicants += counts.applicants;
        subtotal.payers += counts.payers;
        subtotal.revenue += counts.revenue;
        result.channels.set(channel, subtotal);
        result.applicants += counts.applicants;
        result.payers += counts.payers;
        result.revenue += counts.revenue;
      }
      const costs = spend.get(day);
      if (costs) {
        result.hasSpend = true;
        result.meta += Number(costs.meta_spend);
        result.google += Number(costs.google_spend);
      }
    }
    return result;
  });
}
