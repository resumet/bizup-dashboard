export type Platform = "google" | "meta";
export type Status = "active" | "paused" | "unknown";
export type Metrics = {
  cost: number;
  db: number;
  impressions: number;
  clicks: number;
};
export type Ad = {
  name: string;
  campaign: string;
  campaignId?: string;
  group?: string;
  adStatus?: string;
  adType?: string;
  platform: Platform;
  webinar: string;
  url: string;
  image: string;
};
export type Day = Metrics & { ad: number; date: string; sheet: string };
export type CourseDay = {
  date: string;
  google: number | null;
  meta: number | null;
  chat: number | null;
};
export type Snapshot = {
  ads: Ad[];
  days: Day[];
  statuses: Record<string, Status>;
  courses: { sheet: string; label: string }[];
  outcomes: Record<string, CourseDay[]>;
  latest: Partial<Record<Platform, string>>;
};
export const labels = {
  google: "구글",
  meta: "메타",
  active: "집행 중",
  paused: "중지",
  unknown: "상태 미확인",
};
export const campaignKey = (ad: Ad) =>
  JSON.stringify([ad.platform, ad.campaignId || ad.campaign]);
export const empty = (): Metrics => ({
  cost: 0,
  db: 0,
  clicks: 0,
  impressions: 0,
});
export function add(target: Metrics, row: Metrics) {
  target.cost += row.cost;
  target.db += row.db;
  target.clicks += row.clicks;
  target.impressions += row.impressions;
}
export const unit = (cost: number, count: number) =>
  count > 0 ? cost / count : null;
export function shift(date: string, days: number) {
  return new Date(Date.parse(date) + days * 86400000)
    .toISOString()
    .slice(0, 10);
}
export function report(
  data: Snapshot,
  start: string,
  end: string,
  sheet: string,
  platform: string,
  status: string,
) {
  const previous = shift(
    start,
    -(1 + Math.round((Date.parse(end) - Date.parse(start)) / 86400000)),
  );
  const total = empty(),
    prior = empty();
  const daily = new Map<string, Metrics>();
  const campaigns = new Map<
    string,
    {
      key: string;
      name: string;
      platform: Platform;
      status: Status;
      metrics: Metrics;
      ads: Map<number, Metrics>;
    }
  >();
  for (const row of data.days) {
    if (row.date < previous || row.date > end || (sheet && row.sheet !== sheet))
      continue;
    const ad = data.ads[row.ad];
    const key = campaignKey(ad);
    const state = data.statuses[key] ?? "unknown";
    if ((platform && platform !== ad.platform) || (status && status !== state))
      continue;
    if (row.date < start) {
      add(prior, row);
      continue;
    }
    add(total, row);
    const dayKey = ad.platform + row.date;
    const day = daily.get(dayKey) ?? empty();
    add(day, row);
    daily.set(dayKey, day);
    const campaign = campaigns.get(key) ?? {
      key,
      name: ad.campaign,
      platform: ad.platform,
      status: state,
      metrics: empty(),
      ads: new Map<number, Metrics>(),
    };
    add(campaign.metrics, row);
    const metrics = campaign.ads.get(row.ad) ?? empty();
    add(metrics, row);
    campaign.ads.set(row.ad, metrics);
    campaigns.set(key, campaign);
  }
  const ordered = [...campaigns.values()]
    .sort(
      (a, b) => b.metrics.db - a.metrics.db || b.metrics.cost - a.metrics.cost,
    )
    .map((c) => ({
      ...c,
      ads: [...c.ads].sort(
        (a, b) => b[1].db - a[1].db || b[1].cost - a[1].cost,
      ),
    }));
  return { total, prior, daily, campaigns: ordered };
}
