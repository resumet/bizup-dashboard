import type { WebinarMetrics } from "@/lib/course-webinars/metrics";
import type { DailySpend } from "./closing-report-daily";
import { outcomeRatio } from "@/lib/ad-performance/outcome-summary";

export type ClosingAdRow = DailySpend & {
  google_impressions: number;
  meta_impressions: number;
  google_ad_leads: number;
  meta_ad_leads: number;
  chat_room_members: number | null;
};

export type ClosingAudience = Pick<WebinarMetrics,
  "group_chat_count" | "live_start_count" | "live_peak_count" | "live_end_count">;

export function summarizeClosingAds(
  rows: readonly ClosingAdRow[],
  saved?: ClosingAudience | null,
  measured?: Partial<ClosingAudience>,
) {
  function totals(channel: "google" | "meta") {
    let spend = 0, leads = 0, impressions = 0;
    for (const row of rows) {
      spend += Number(row[`${channel}_spend`]);
      leads += Number(row[`${channel}_ad_leads`]);
      impressions += Number(row[`${channel}_impressions`]);
    }
    return { spend, leads, impressions };
  }
  const google = totals("google");
  const meta = totals("meta");
  function costs(label: string, { spend, leads, impressions }: typeof google) {
    return {
      label,
      spend: rows.length ? spend : null,
      cpl: leads > 0 ? spend / leads : null,
      cpm: impressions > 0 ? spend / impressions * 1_000 : null,
    };
  }
  // The query is ordered by metric_date. Chat counts are cumulative snapshots.
  const latestChat = rows.findLast(row => row.chat_room_members != null)?.chat_room_members;
  const chat = saved?.group_chat_count ?? latestChat ?? null;
  const peakChat = rows.reduce<number | null>((max, row) => row.chat_room_members == null
    ? max : Math.max(max ?? 0, Number(row.chat_room_members)), chat);
  return {
    channels: [
      costs("구글", google),
      costs("메타", meta),
      costs("합계", {
        spend: google.spend + meta.spend,
        leads: google.leads + meta.leads,
        impressions: google.impressions + meta.impressions,
      }),
    ],
    chat, peakChat,
    start: saved?.live_start_count ?? measured?.live_start_count ?? null,
    peak: saved?.live_peak_count ?? measured?.live_peak_count ?? null,
    end: saved?.live_end_count ?? measured?.live_end_count ?? null,
  };
}

export function closingOutcomes(
  ads: ReturnType<typeof summarizeClosingAds>,
  database: number | null,
  payments: number,
  revenue: number,
) {
  const liveToDb = outcomeRatio(ads.peak, database);
  const liveToChat = outcomeRatio(ads.peak, ads.peakChat);
  return {
    database, payments, revenue, liveToDb, liveToChat,
    lowDb: liveToDb !== null && liveToDb < 30,
    lowChat: liveToChat !== null && liveToChat < 25,
    chatToDb: outcomeRatio(ads.chat, database),
    endToChat: outcomeRatio(ads.end, ads.peakChat),
    paymentToDb: outcomeRatio(payments, database),
    paymentToChat: outcomeRatio(payments, ads.chat),
    paymentToLive: outcomeRatio(payments, ads.peak),
    revenueMultiple: outcomeRatio(revenue, ads.channels[2].spend, true),
  };
}
