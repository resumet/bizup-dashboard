type Counts = { applicants: number; payers: number; revenue: number };
export type DailySpend = { metric_date: string; google_spend: number; meta_spend: number };

export function summarizeDailyChannels(
  applications: { day: string; channel: string }[],
  payments: { day: string; payer: string | null; revenue: number }[],
  channelByPayer: ReadonlyMap<string, string>,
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
  for (const { day, payer, revenue } of payments) {
    const channel = (payer && channelByPayer.get(payer)) || "UTM 미확인";
    const current = counts(day, channel);
    current.revenue += revenue;
    const key = JSON.stringify([day, payer]);
    if (!payer || !seen.has(key)) current.payers++;
    seen.add(key);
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
