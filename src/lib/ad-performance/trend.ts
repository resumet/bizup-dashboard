import { calculateDailyAdSpend, firstPaidMetricDate } from "./calculation";
import type { AdPerformanceDailyMetric } from "./types";

export function adPerformanceTrend(metrics: AdPerformanceDailyMetric[], excludedDate?: string) {
  const start = excludedDate ? firstPaidMetricDate(metrics) ?? excludedDate : undefined;
  let cumulativeAdLeads = 0;
  return calculateDailyAdSpend(metrics).map((row) => {
    const adLeads = row.googleAdLeads + row.metaAdLeads;
    cumulativeAdLeads += adLeads;
    return {
      date: row.metricDate,
      adLeads: cumulativeAdLeads,
      adLeadCost: adLeads > 0 ? row.totalSpend / adLeads : null,
      landingLeadCost: row.totalLandingLeadCost,
      chatRoomEntrantCost: row.chatRoomEntrantCost,
      chatMembers: row.chatRoomMembers,
    };
  }).filter(row => !start || row.date > start);
}
