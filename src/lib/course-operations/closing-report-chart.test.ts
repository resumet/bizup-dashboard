import assert from "node:assert/strict";
import test from "node:test";
import { closingReportChartDays, relativeApplicationDayLabel } from "./closing-report-chart";

test("한국 날짜 기준으로 웨비나 24일 전부터 이틀 후까지 빠진 날을 채운다", () => {
  const days = [
    { day: "2028-03-01", count: 11 },
    { day: "2028-02-29", count: 3 },
    { day: "2028-02-27", count: 2 },
    { day: "2028-02-25", count: 0 },
    { day: "2028-03-04", count: 5 },
  ];
  const series = closingReportChartDays(days, "2028-02-29T15:30:00Z");
  assert.ok(series);
  assert.equal(series.length, 27);
  assert.equal(series[0].day, "2028-02-06");
  assert.ok(series.slice(0, -6).every(point => point.count === 0 && !point.isPeak));
  assert.deepEqual(series.slice(-6), [
    { day: "2028-02-27", offset: -3, count: 2, isPeak: false },
    { day: "2028-02-28", offset: -2, count: 0, isPeak: false },
    { day: "2028-02-29", offset: -1, count: 3, isPeak: false },
    { day: "2028-03-01", offset: 0, count: 11, isPeak: true },
    { day: "2028-03-02", offset: 1, count: 0, isPeak: false },
    { day: "2028-03-03", offset: 2, count: 0, isPeak: false },
  ]);
  assert.deepEqual([-24, -11, -1, 0, 1, 2].map(relativeApplicationDayLabel), ["24D", "11D", "1D", "당일", "+1D", "+2D"]);
});

test("기간의 마지막 날 하루만 결제자가 있는 경우와 결제자나 웨비나 일정이 없는 경우를 구분한다", () => {
  const webinar = "2026-12-31T19:30:00+09:00";
  const series = closingReportChartDays([{ day: "2027-01-02", count: 5 }], webinar);
  assert.ok(series);
  assert.equal(series.length, 27);
  assert.deepEqual(series.filter(point => point.isPeak), [{ day: "2027-01-02", offset: 2, count: 5, isPeak: true }]);
  assert.deepEqual(closingReportChartDays([{ day: "2026-12-31", count: 0 }, { day: "2027-01-03", count: 9 }], webinar), []);
  assert.deepEqual(closingReportChartDays([{ day: "2026-11-31", count: 1 }], webinar), []);
  assert.equal(closingReportChartDays([], null), null);
  assert.equal(closingReportChartDays([], "invalid"), null);
});

test("24일 전과 이틀 후 사이에서 결제자가 가장 많은 모든 신청일만 표시한다", () => {
  const webinar = "2026-12-30T15:15:00Z"; // Dec 31 in Seoul
  const series = closingReportChartDays([
    { day: "2026-12-06", count: 100 },
    { day: "2026-12-07", count: 12 },
    { day: "2026-12-20", count: 1 },
    { day: "2027-01-02", count: 12 },
    { day: "2027-01-03", count: 200 },
  ], webinar);
  assert.ok(series);
  assert.equal(series.length, 27);
  assert.deepEqual(series.filter(point => point.isPeak).map(point => point.offset), [-24, 2]);
  assert.equal(series.find(point => point.offset === -11)?.count, 1);
  assert.deepEqual(closingReportChartDays([{ day: "2026-12-06", count: 3 }], webinar), []);
});
