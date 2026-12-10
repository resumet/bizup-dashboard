import assert from "node:assert/strict";
import test from "node:test";
import { closingReportChartDays, relativeApplicationDayLabel } from "./closing-report-chart";

test("한국 날짜 기준으로 결제자가 있는 첫 신청일부터 웨비나 이틀 후까지 빠진 날을 채운다", () => {
  const days = [
    { day: "2028-03-01", count: 11 },
    { day: "2028-02-29", count: 3 },
    { day: "2028-02-27", count: 2 },
    { day: "2028-02-25", count: 0 },
    { day: "2028-03-04", count: 5 },
  ];
  assert.deepEqual(closingReportChartDays(days, "2028-02-29T15:30:00Z"), [
    { day: "2028-02-27", offset: -3, count: 2 },
    { day: "2028-02-28", offset: -2, count: 0 },
    { day: "2028-02-29", offset: -1, count: 3 },
    { day: "2028-03-01", offset: 0, count: 11 },
    { day: "2028-03-02", offset: 1, count: 0 },
    { day: "2028-03-03", offset: 2, count: 0 },
  ]);
  assert.deepEqual([-2, -1, 0, 1, 2].map(relativeApplicationDayLabel), ["2일 전", "1일 전", "당일", "1일 후", "2일 후"]);
});

test("기간의 마지막 날 하루만 결제자가 있는 경우와 결제자나 웨비나 일정이 없는 경우를 구분한다", () => {
  const webinar = "2026-12-31T19:30:00+09:00";
  assert.deepEqual(closingReportChartDays([{ day: "2027-01-02", count: 5 }], webinar), [
    { day: "2027-01-02", offset: 2, count: 5 },
  ]);
  assert.deepEqual(closingReportChartDays([{ day: "2026-12-31", count: 0 }, { day: "2027-01-03", count: 9 }], webinar), []);
  assert.deepEqual(closingReportChartDays([{ day: "2026-11-31", count: 1 }], webinar), []);
  assert.equal(closingReportChartDays([], null), null);
  assert.equal(closingReportChartDays([], "invalid"), null);
});
