import type { AdPerformanceDailyMetric, AdPerformanceOrganicChannel, AdPerformanceSummary } from "./types";

export function forecastPaidLeads(summary: AdPerformanceSummary, totalBudget: number) {
  const { paidLandingLeadCost, paidLandingLeads, remainingBudget } = summary;
  const cpl = paidLandingLeadCost !== null && paidLandingLeadCost > 0 ? paidLandingLeadCost : null;
  const additional = totalBudget <= 0 ? null : remainingBudget <= 0 ? 0
    : cpl === null ? null : Math.round(remainingBudget / cpl);
  return { cpl, additional, final: additional === null ? null : paidLandingLeads + additional };
}

export function organicChannelGroup(channel: string) {
  const name = channel.normalize("NFKC").replace(/\s/gu, "").toLowerCase();
  if (["인스타", "인스타그램", "instagram"].includes(name)) return "instagram";
  if (["경로불명", "unknown"].includes(name)) return "unknown";
  return "youtube";
}

export function summarizeOrganicChannels(metrics: AdPerformanceDailyMetric[], channels: AdPerformanceOrganicChannel[]) {
  const names = new Map(channels.map((channel) => [channel.id, channel.name]));
  let total = 0;
  let instagram = 0;
  let unknown = 0;
  const other = new Map<string, number>();
  for (const metric of metrics) {
    for (const [id, count] of Object.entries(metric.organicLeads)) {
      const name = names.get(id) ?? id;
      if (name.startsWith("오가닉 · ")) {
        other.set(name, (other.get(name) ?? 0) + count);
        continue;
      }
      const group = organicChannelGroup(name);
      total += count;
      if (group === "instagram") instagram += count;
      else if (group === "unknown") unknown += count;
    }
  }
  // Youtube includes every remaining source, including individually named channels.
  return [
    { id: "instagram", name: "인스타", count: instagram },
    { id: "youtube", name: "유튜브", count: total - instagram - unknown },
    ...Array.from(other, ([name, count]) => ({ id: name, name, count })),
    { id: "unknown", name: "경로불명", count: unknown },
  ];
}

export function calculateDailyAdSpend(metrics: AdPerformanceDailyMetric[]) {
  let cumulativeSpend = 0;
  let cumulativePaidLandingLeads = 0;
  let cumulativeOrganicLandingLeads = 0;
  const membersByDate = new Map(metrics.map(metric => [metric.metricDate, metric.chatRoomMembers]));
  return [...metrics].sort((a, b) => a.metricDate.localeCompare(b.metricDate)).map((metric) => {
    const totalSpend = metric.googleSpend + metric.metaSpend;
    const paidLandingLeads = metric.googleLandingLeads + metric.metaLandingLeads;
    const organicLandingLeads = Object.values(metric.organicLeads).reduce(
      (sum, value) => sum + value,
      0,
    );
    const totalDatabaseLeads = paidLandingLeads + organicLandingLeads;
    cumulativeSpend += totalSpend;
    cumulativePaidLandingLeads += paidLandingLeads;
    cumulativeOrganicLandingLeads += organicLandingLeads;
    const cumulativeTotalDatabaseLeads = cumulativePaidLandingLeads + cumulativeOrganicLandingLeads;
    const previousDate = new Date(`${metric.metricDate}T00:00:00Z`);
    previousDate.setUTCDate(previousDate.getUTCDate() - 1);
    const previousMembers = membersByDate.get(previousDate.toISOString().slice(0, 10));
    const chatRoomEntrants = metric.chatRoomMembers != null && previousMembers != null
      ? metric.chatRoomMembers - previousMembers : null;
    const googleAdLeadCost = unitCost(metric.googleSpend, metric.googleAdLeads);
    const metaAdLeadCost = unitCost(metric.metaSpend, metric.metaAdLeads);
    const googleLandingLeadCost = unitCost(metric.googleSpend, metric.googleLandingLeads);
    const metaLandingLeadCost = unitCost(metric.metaSpend, metric.metaLandingLeads);
    return {
      ...metric,
      totalSpend,
      cumulativeSpend,
      paidLandingLeads,
      organicLandingLeads,
      totalDatabaseLeads,
      cumulativePaidLandingLeads,
      cumulativeOrganicLandingLeads,
      cumulativeTotalDatabaseLeads,
      googleAdLeadCost, metaAdLeadCost, googleLandingLeadCost, metaLandingLeadCost,
      googleLeadCostDifference: googleLandingLeadCost !== null && googleAdLeadCost !== null ? googleLandingLeadCost - googleAdLeadCost : null,
      metaLeadCostDifference: metaLandingLeadCost !== null && metaAdLeadCost !== null ? metaLandingLeadCost - metaAdLeadCost : null,
      chatRoomEntrants,
      chatRoomEntrantCost: chatRoomEntrants === null ? null : unitCost(totalSpend, chatRoomEntrants),
      totalLandingLeadCost: unitCost(totalSpend, paidLandingLeads),
    };
  });
}

function ratio(numerator: number, denominator: number) {
  return denominator > 0 ? numerator / denominator * 100 : null;
}

function unitCost(amount: number, count: number) {
  return count > 0 ? amount / count : null;
}

export function chatRoomTarget(metrics: AdPerformanceDailyMetric[], totalBudget: number) {
  const { adLeadCost: cpl } = summarizeAdPerformance(metrics, totalBudget);
  return totalBudget > 0 && cpl !== null && cpl > 0 ? Math.ceil(totalBudget / cpl) : null;
}

export function firstPaidMetricDate(metrics: AdPerformanceDailyMetric[]) {
  return metrics.filter(m => m.googleSpend + m.metaSpend > 0).map(m => m.metricDate).sort()[0];
}

export function summarizeAdPerformance(
  metrics: AdPerformanceDailyMetric[],
  totalBudget: number,
): AdPerformanceSummary {
  const total = metrics.reduce((result, metric) => {
    result.googleImpressions += metric.googleImpressions;
    result.metaImpressions += metric.metaImpressions;
    result.googleClicks += metric.googleClicks;
    result.metaClicks += metric.metaClicks;
    result.googleAdLeads += metric.googleAdLeads;
    result.metaAdLeads += metric.metaAdLeads;
    result.googleLandingLeads += metric.googleLandingLeads;
    result.metaLandingLeads += metric.metaLandingLeads;
    result.spend += metric.googleSpend + metric.metaSpend;
    result.googleSpend += metric.googleSpend;
    result.metaSpend += metric.metaSpend;
    result.paidLandingLeads += metric.googleLandingLeads + metric.metaLandingLeads;
    result.organicLandingLeads += Object.values(metric.organicLeads).reduce((sum, value) => sum + value, 0);
    return result;
  }, {
    googleImpressions: 0,
    metaImpressions: 0,
    googleClicks: 0,
    metaClicks: 0,
    googleAdLeads: 0,
    metaAdLeads: 0,
    googleLandingLeads: 0,
    metaLandingLeads: 0,
    spend: 0,
    googleSpend: 0,
    metaSpend: 0,
    paidLandingLeads: 0,
    organicLandingLeads: 0,
  });
  const impressions = total.googleImpressions + total.metaImpressions;
  const clicks = total.googleClicks + total.metaClicks;
  const adLeads = total.googleAdLeads + total.metaAdLeads;
  const dailyMetrics = calculateDailyAdSpend(metrics);
  const firstPaid = firstPaidMetricDate(metrics);
  const before = dailyMetrics.filter(row => firstPaid && row.metricDate < firstPaid);
  const priorChat = before.findLast(row => row.chatRoomMembers != null)?.chatRoomMembers ?? 0;
  const priorPaid = before.reduce((sum, row) => sum + row.googleLandingLeads + row.metaLandingLeads, 0);
  const priorAds = before.reduce((sum, row) => sum + row.googleAdLeads + row.metaAdLeads, 0);
  const latestMetric = dailyMetrics.at(-1);
  const latestChatRoomMembers = dailyMetrics
    .findLast((metric) => metric.chatRoomMembers !== null)
    ?.chatRoomMembers ?? 0;

  return {
    ...total,
    impressions,
    clicks,
    adLeads,
    totalDatabaseLeads: total.paidLandingLeads + total.organicLandingLeads,
    adminCumulativeLeads: latestMetric?.adminCumulativeLeads ?? 0,
    latestChatRoomMembers,
    chatRoomEntrantCost: unitCost(total.spend, latestChatRoomMembers - priorChat),
    remainingBudget: totalBudget - total.spend,
    googleClickConversionRate: ratio(total.googleClicks, total.googleImpressions),
    clickConversionRate: ratio(clicks, impressions),
    metaClickConversionRate: ratio(total.metaClicks, total.metaImpressions),
    googleLandingConversionRate: ratio(total.googleAdLeads, total.googleClicks),
    landingConversionRate: ratio(adLeads, clicks),
    metaLandingConversionRate: ratio(total.metaAdLeads, total.metaClicks),
    adLeadCost: unitCost(total.spend, adLeads - priorAds),
    paidLandingLeadCost: unitCost(total.spend, total.paidLandingLeads - priorPaid),
  };
}
