import assert from "node:assert/strict";
import test from "node:test";

import {
  createDashboardSchema,
  DEFAULT_AD_PERFORMANCE_BUDGET,
  defaultAdPerformanceStartDate,
  metricSchema,
  updateDashboardSchema,
} from "./validation";

const metric = {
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
  organicLeads: {},
};
const courseId = "00000000-0000-4000-8000-000000000003";

test("톡방인원은 미입력과 0을 구분하고 음수 및 소수는 거부한다", () => {
  assert.equal(metricSchema.parse({ ...metric, chatRoomMembers: null }).chatRoomMembers, null);
  assert.equal(metricSchema.parse({ ...metric, chatRoomMembers: 0 }).chatRoomMembers, 0);
  assert.equal(metricSchema.parse(metric).chatRoomMembers, undefined);
  assert.equal(metricSchema.safeParse({ ...metric, chatRoomMembers: -1 }).success, false);
  assert.equal(metricSchema.safeParse({ ...metric, chatRoomMembers: 1.5 }).success, false);
});

test("새 광고성과는 사전 입력 없이 생성한다", () => {
  assert.equal(createDashboardSchema.safeParse({}).success, true);
  assert.equal(createDashboardSchema.safeParse({ courseId }).success, false);
});

test("새 광고성과 기본값은 생성일과 3천만원이다", () => {
  assert.equal(DEFAULT_AD_PERFORMANCE_BUDGET, 30_000_000);
  assert.equal(
    defaultAdPerformanceStartDate(new Date("2026-09-30T15:30:00.000Z")),
    "2026-10-01",
  );
});

test("날짜별 지표는 중복되거나 광고 시작일보다 빠를 수 없다", () => {
  const settings = { courseId, startDate: "2026-09-23", totalBudget: 0 };
  assert.equal(updateDashboardSchema.safeParse({ ...settings, endDate: null }).success, true);
  assert.equal(updateDashboardSchema.safeParse({ ...settings, endDate: settings.startDate }).success, true);
  assert.equal(updateDashboardSchema.safeParse({ ...settings, endDate: "2026-09-22" }).success, false);
  assert.equal(updateDashboardSchema.safeParse({ courseId, startDate: "2026-09-23", totalBudget: 0, metrics: [metric, metric] }).success, false);
  assert.equal(updateDashboardSchema.safeParse({ courseId, startDate: "2026-09-24", totalBudget: 0, metrics: [metric] }).success, false);
  assert.equal(updateDashboardSchema.safeParse({ courseId, startDate: "2026-09-23", totalBudget: 0, metrics: [{ ...metric, organicLeads: { invalid: 1 } }] }).success, false);
});

test("사전설정은 기존 성과 데이터를 다시 검증하지 않고 저장할 수 있다", () => {
  assert.equal(updateDashboardSchema.safeParse({
    courseId,
    startDate: "2026-09-24",
    totalBudget: 0,
  }).success, true);
});

test("날짜 변경은 변경 대상 원시데이터가 포함된 경우만 허용한다", () => {
  const renamed = { ...metric, metricDate: "2026-09-24" };
  assert.equal(updateDashboardSchema.safeParse({
    courseId,
    startDate: "2026-09-23",
    totalBudget: 0,
    metrics: [renamed],
    renamedMetricDate: { from: "2026-09-23", to: "2026-09-24" },
  }).success, true);
  assert.equal(updateDashboardSchema.safeParse({
    courseId,
    startDate: "2026-09-23",
    totalBudget: 0,
    metrics: [metric],
    renamedMetricDate: { from: "2026-09-23", to: "2026-09-24" },
  }).success, false);
});
