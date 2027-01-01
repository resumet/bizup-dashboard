import assert from "node:assert/strict";
import test from "node:test";

import { calculateDailyAdSpend, chatRoomTarget, forecastPaidLeads, summarizeAdPerformance, summarizeOrganicChannels } from "./calculation";
import type { AdPerformanceDailyMetric } from "./types";

const metric: AdPerformanceDailyMetric = {
  metricDate: "2026-09-23",
  googleImpressions: 8_000,
  metaImpressions: 2_000,
  googleClicks: 200,
  metaClicks: 100,
  googleAdLeads: 20,
  metaAdLeads: 10,
  googleSpend: 300_000,
  metaSpend: 200_000,
  googleLandingLeads: 18,
  metaLandingLeads: 7,
  adminCumulativeLeads: 28,
  chatRoomMembers: null,
  organicLeads: { blog: 5, youtube: 3 },
};

test("유입 예측은 구글·메타 랜딩 접수와 누적 비용만 사용하고 예상 건수를 반올림한다", () => {
  const forecast = (budget: number, row = metric) => forecastPaidLeads(summarizeAdPerformance([row], budget), budget);
  assert.deepEqual(forecast(1_010_000), { cpl: 20_000, additional: 26, final: 51 });
  assert.deepEqual(forecast(0), { cpl: 20_000, additional: null, final: null });
  assert.deepEqual(forecast(450_000), { cpl: 20_000, additional: 0, final: 25 });
  assert.deepEqual(forecast(500_000), { cpl: 20_000, additional: 0, final: 25 });
  assert.deepEqual(forecast(600_000, { ...metric, googleLandingLeads: 0, metaLandingLeads: 0 }), { cpl: null, additional: null, final: null });
  assert.deepEqual(forecast(600_000, { ...metric, googleSpend: 0, metaSpend: 0 }), { cpl: null, additional: null, final: null });
});

test("목표 톡방 인원은 누적 광고비를 누적 광고 DB로 나눈 CPL로 계산한다", () => {
  const latest = { ...metric, metricDate: "2026-09-25", googleSpend: 100, metaSpend: 200, googleAdLeads: 1, metaAdLeads: 2 };
  const input = [latest, metric];
  const original = structuredClone(input);
  // 누적 광고비 500,300원 / 누적 광고 DB 33건. 날짜별 CPL의 평균이 아니다.
  assert.equal(chatRoomTarget(input, 1_000_000), 66);
  assert.deepEqual(input, original);
  assert.equal(chatRoomTarget(input, 0), null);
  assert.equal(chatRoomTarget([], 1000), null);
  assert.equal(chatRoomTarget([metric, { ...latest, googleAdLeads: 0, metaAdLeads: 0 }], 1_000_000), 60);
  assert.equal(chatRoomTarget([{ ...latest, googleAdLeads: 0, metaAdLeads: 0 }], 1000), null);
  assert.equal(chatRoomTarget([{ ...latest, googleSpend: 0, metaSpend: 0 }], 1000), null);
});

test("오가닉 카드는 인스타·유튜브·경로불명으로 고정하고 유튜브에 나머지 모든 경로를 합산한다", () => {
  const channels = [
    { id: "youtube", name: "유튜브", sortOrder: 2 },
    { id: "instagram", name: "인스타", sortOrder: 1 },
    { id: "other", name: "꿈꾸는사람들", sortOrder: 3 },
    { id: "unknown", name: "경로불명", sortOrder: 4 },
  ];
  const snapshot = structuredClone(channels);
  const metrics: AdPerformanceDailyMetric[] = [
    { ...metric, organicLeads: { youtube: 3, instagram: 7, other: 10, unknown: 2 } },
    { ...metric, organicLeads: { youtube: 5, other: 20, lost: 4, unknown: 3 } },
  ];
  const result = summarizeOrganicChannels(metrics, channels);
  assert.deepEqual(result.map((item) => [item.name, item.count]), [["인스타", 7], ["유튜브", 42], ["경로불명", 5]]);
  assert.equal(result.reduce((sum, item) => sum + item.count, 0), summarizeAdPerformance(metrics, 0).organicLandingLeads);
  assert.deepEqual(channels, snapshot);
  assert.deepEqual(summarizeOrganicChannels([], []).map((item) => [item.name, item.count]), [["인스타", 0], ["유튜브", 0], ["경로불명", 0]]);
});

test("여러 인스타·경로불명 표기를 합치되 메타데이터가 없는 나머지는 유튜브에 포함한다", () => {
  const result = summarizeOrganicChannels([{ ...metric, organicLeads: { insta1: 2, insta2: 5, unknown1: 3, unknown2: 4, missing: 11 } }], [
    { id: "insta1", name: "인스타", sortOrder: 3 }, { id: "insta2", name: " 인스타그램 ", sortOrder: 0 },
    { id: "unknown1", name: "경로불명", sortOrder: 2 }, { id: "unknown2", name: " 경로 불명 ", sortOrder: 1 },
  ]);
  assert.deepEqual(result.map((item) => [item.name, item.count]), [["인스타", 7], ["유튜브", 11], ["경로불명", 7]]);
});

test("광고비는 날짜순으로 누적하고 빈 날짜는 이전 누적액을 유지한다", () => {
  const rows = [
    { ...metric, metricDate: "2026-09-26", googleSpend: 0, metaSpend: 0 },
    { ...metric, metricDate: "2026-09-23" },
    { ...metric, metricDate: "2026-09-25", googleSpend: 100_000, metaSpend: 50_000 },
  ];
  const result = calculateDailyAdSpend(rows);
  assert.deepEqual(result.map(({ metricDate, totalSpend, cumulativeSpend }) => [metricDate, totalSpend, cumulativeSpend]), [
    ["2026-09-23", 500_000, 500_000], ["2026-09-25", 150_000, 650_000], ["2026-09-26", 0, 650_000],
  ]);
  assert.equal(rows[0].metricDate, "2026-09-26");
  assert.equal(result.at(-1)?.cumulativeSpend, summarizeAdPerformance(rows, 0).spend);
  assert.equal(calculateDailyAdSpend(rows.map(row => row.metricDate === "2026-09-23" ? { ...row, googleSpend: 0 } : row)).at(-1)?.cumulativeSpend, 350_000);
  assert.equal(calculateDailyAdSpend(rows.filter(row => row.metricDate !== "2026-09-23")).at(-1)?.cumulativeSpend, 150_000);
  assert.deepEqual(calculateDailyAdSpend([]), []);
});

test("톡방 일일 입장은 실제 전일 대비로 계산한다", () => {
  const rows = calculateDailyAdSpend([
    { ...metric, metricDate: "2026-10-01", chatRoomMembers: 130 },
    { ...metric, metricDate: "2026-09-30", chatRoomMembers: 100 },
    { ...metric, metricDate: "2026-10-02", chatRoomMembers: 120 },
    { ...metric, metricDate: "2026-10-04", chatRoomMembers: 150 },
    { ...metric, metricDate: "2026-10-05", chatRoomMembers: null },
    { ...metric, metricDate: "2026-10-06", chatRoomMembers: 0 },
    { ...metric, metricDate: "2026-10-07", chatRoomMembers: 0 },
  ]);
  assert.deepEqual(rows.map(row => row.chatRoomEntrants), [null, 30, -10, null, null, null, 0]);
  assert.equal(rows[0].chatRoomEntrantCost, null);
  assert.equal(rows[1].chatRoomEntrantCost, 500_000 / 30);
  assert.equal(rows[2].chatRoomEntrantCost, null);
  assert.equal(rows[4].chatRoomEntrantCost, null);
  assert.equal(rows[6].chatRoomEntrantCost, null);
  assert.equal(rows[1].totalLandingLeadCost, 500_000 / 25);
  assert.equal(rows[1].googleLeadCostDifference, 300_000 / 18 - 300_000 / 20);
  assert.equal(rows[1].metaLeadCostDifference, 200_000 / 7 - 200_000 / 10);
});

test("상세 요약은 최종 톡방누적인원과 그 인원을 기준으로 한 단가를 표시한다", () => {
  const summary = summarizeAdPerformance(
    [
      { ...metric, metricDate: "2026-10-01", chatRoomMembers: 130 },
      { ...metric, metricDate: "2026-09-30", chatRoomMembers: 100 },
      { ...metric, metricDate: "2026-10-02", chatRoomMembers: null },
    ],
    0,
  );
  assert.equal(summary.latestChatRoomMembers, 130);
  assert.equal(summary.chatRoomEntrantCost, 1_500_000 / 130);
});

test("DB당 단가는 매체별 광고비와 해당 접수 건수로 계산한다", () => {
  const [row] = calculateDailyAdSpend([metric]);
  assert.equal(row.googleAdLeadCost, 300_000 / 20);
  assert.equal(row.metaAdLeadCost, 200_000 / 10);
  assert.equal(row.googleLandingLeadCost, 300_000 / 18);
  assert.equal(row.metaLandingLeadCost, 200_000 / 7);
  assert.equal(row.paidLandingLeads, 25);
  assert.equal(row.organicLandingLeads, 8);
  assert.equal(row.totalDatabaseLeads, 33);
  assert.equal(row.cumulativePaidLandingLeads, 25);
  assert.equal(row.cumulativeOrganicLandingLeads, 8);
  assert.equal(row.cumulativeTotalDatabaseLeads, 33);
  const [empty] = calculateDailyAdSpend([{ ...metric, googleAdLeads: 0, metaAdLeads: 0, googleLandingLeads: 0, metaLandingLeads: 0 }]);
  assert.deepEqual([empty.googleAdLeadCost, empty.metaAdLeadCost, empty.googleLandingLeadCost, empty.metaLandingLeadCost], [null, null, null, null]);
  assert.equal(empty.googleLeadCostDifference, null);
  assert.equal(empty.totalLandingLeadCost, null);
  assert.equal(calculateDailyAdSpend([{ ...metric, googleSpend: 0 }])[0].googleAdLeadCost, 0);
});

test("매체별 누적광고비 합계는 전체 누적광고비와 일치한다", () => {
  const result = summarizeAdPerformance([metric, { ...metric, metricDate: "2026-09-24", googleSpend: 100_000, metaSpend: 50_000 }], 0);
  assert.equal(result.googleSpend, 400_000);
  assert.equal(result.metaSpend, 250_000);
  assert.equal(result.spend, result.googleSpend + result.metaSpend);
  const empty = summarizeAdPerformance([], 0);
  assert.equal(empty.googleSpend, 0);
  assert.equal(empty.metaSpend, 0);
});

test("랜딩접수·오가닉·전체 DB 누적값은 날짜순으로 합산한다", () => {
  const rows = calculateDailyAdSpend([
    { ...metric, metricDate: "2026-09-25", googleLandingLeads: 3, metaLandingLeads: 2, organicLeads: { blog: 4 } },
    { ...metric, metricDate: "2026-09-24", googleLandingLeads: 5, metaLandingLeads: 1, organicLeads: { blog: 2, youtube: 1 } },
  ]);
  assert.deepEqual(
    rows.map((row) => [
      row.metricDate,
      row.cumulativePaidLandingLeads,
      row.cumulativeOrganicLandingLeads,
      row.cumulativeTotalDatabaseLeads,
    ]),
    [
      ["2026-09-24", 6, 3, 9],
      ["2026-09-25", 11, 7, 18],
    ],
  );
});

test("Google과 Meta 광고 원시값을 합산해 핵심 성과를 계산한다", () => {
  const result = summarizeAdPerformance([metric], 1_000_000);
  assert.equal(result.impressions, 10_000);
  assert.equal(result.clicks, 300);
  assert.equal(result.adLeads, 30);
  assert.equal(result.spend, 500_000);
  assert.equal(result.googleSpend, 300_000);
  assert.equal(result.metaSpend, 200_000);
  assert.equal(result.googleAdLeads, 20);
  assert.equal(result.metaAdLeads, 10);
  assert.equal(result.googleLandingLeads, 18);
  assert.equal(result.metaLandingLeads, 7);
  assert.equal(result.remainingBudget, 500_000);
  assert.equal(result.googleClickConversionRate, 2.5);
  assert.equal(result.metaClickConversionRate, 5);
  assert.equal(result.clickConversionRate, 3);
  assert.equal(result.googleLandingConversionRate, 10);
  assert.equal(result.metaLandingConversionRate, 10);
  assert.equal(result.landingConversionRate, 10);
  assert.equal(result.adLeadCost, 500_000 / 30);
  assert.equal(result.paidLandingLeadCost, 20_000);
  assert.equal(result.paidLandingLeads, 25);
  assert.equal(result.organicLandingLeads, 8);
  assert.equal(result.totalDatabaseLeads, 33);
  assert.equal(result.adminCumulativeLeads, 28);
  assert.equal(result.latestChatRoomMembers, 0);
  assert.equal(result.chatRoomEntrantCost, null);
});

test("분모가 없는 전환율과 단가는 null로 반환한다", () => {
  const empty: AdPerformanceDailyMetric = {
    metricDate: "2026-09-23",
    googleImpressions: 0,
    metaImpressions: 0,
    googleClicks: 0,
    metaClicks: 0,
    googleAdLeads: 0,
    metaAdLeads: 0,
    googleSpend: 0,
    metaSpend: 0,
    googleLandingLeads: 0,
    metaLandingLeads: 0,
    adminCumulativeLeads: 0,
    chatRoomMembers: null,
    organicLeads: {},
  };
  const result = summarizeAdPerformance([empty], 0);
  assert.equal(result.googleClickConversionRate, null);
  assert.equal(result.metaClickConversionRate, null);
  assert.equal(result.clickConversionRate, null);
  assert.equal(result.googleLandingConversionRate, null);
  assert.equal(result.metaLandingConversionRate, null);
  assert.equal(result.landingConversionRate, null);
  assert.equal(result.adLeadCost, null);
  assert.equal(result.paidLandingLeadCost, null);
});

test("어드민 누적 DB는 날짜가 가장 최신인 직접 입력값을 사용한다", () => {
  const older = { ...metric, metricDate: "2026-09-22", adminCumulativeLeads: 20 };
  assert.equal(summarizeAdPerformance([metric, older], 0).adminCumulativeLeads, 28);
});

test("광고 전 신청은 전체 인원에 포함하되 광고비 단가와 톡방 유입단가에서는 제외한다", () => {
  const early = { ...metric, metricDate:"2026-09-20", googleSpend:0, metaSpend:0, chatRoomMembers:100 };
  const result = summarizeAdPerformance([early, {...metric, chatRoomMembers:120}], 1000000);
  assert.equal(result.paidLandingLeads, 50);
  assert.equal(result.paidLandingLeadCost, 20000);
  assert.equal(result.chatRoomEntrantCost, 25000);
  assert.equal(result.spend, 500000);
});
