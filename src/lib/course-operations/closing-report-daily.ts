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
