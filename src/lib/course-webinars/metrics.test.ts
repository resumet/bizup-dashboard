import assert from "node:assert/strict";
import test from "node:test";
import { emptyWebinarMetrics, formatPeakDuration, groupWebinarsByStart, parsePeakDuration, parseWebinarMetrics, ratio, summarizeWebinars, type WebinarCourse } from "./metrics";

test("웨비나 시각 경계와 미정 일정을 구분하고 섹션마다 가까운 날짜부터 표시한다", () => {
  const dates = ["", "2026-12-09", "2026-12-07", "2026-12-05", "2026-12-08"];
  const courses = dates.map(date => ({ id: date, name: "", instructor_name: "", free_webinar_at: date, metrics: null }));
  const groups = groupWebinarsByStart(courses, Date.parse("2026-12-07"));
  assert.deepEqual(groups.held.map(course => course.id), ["2026-12-07", "2026-12-05"]);
  assert.deepEqual(groups.pending.map(course => course.id), ["2026-12-08", "2026-12-09", ""]);
});

test("최대 도달 시간은 실제 분 단위를 보존하고 시간·분 입력을 왕복한다", () => {
  assert.equal(formatPeakDuration(1.25), "1시간 15분");
  for (const input of ["1.25", "1:25", "1시간 25분"]) {
    assert.equal(formatPeakDuration(parsePeakDuration(input)), "1시간 25분");
  }
  assert.equal(parsePeakDuration(""), null);
  assert.equal(formatPeakDuration(0), "0시간 0분");
  assert.throws(() => parsePeakDuration("1:60"));
});

test("webinar inputs preserve missing versus zero, fractional hours and numeric limits", () => {
  assert.equal(parseWebinarMetrics({ ad_spend: "0", hours_to_peak: "1.5", revenue: "" }).ad_spend, 0);
  assert.equal(parseWebinarMetrics({ hours_to_peak: "1.5" }).hours_to_peak, 1.5);
  assert.equal(parseWebinarMetrics({}).revenue, null);
  for (const input of [{ payment_count: -1 }, { payment_count: 1.1 }, { payment_count: "1e3" }, { payment_count: true }, { hours_to_peak: 1.234 }, { ad_spend: Infinity }, { revenue: 1e13 }, { hours_to_peak: 1001 }, { extra: 1 }, { live_peak_count: 10, live_start_count: 11 }, { live_peak_count: 10, live_end_count: 11 }]) assert.throws(() => parseWebinarMetrics(input));
  assert.equal(parseWebinarMetrics({ live_peak_count: 100, live_start_count: 100, live_end_count: 0 }).live_end_count, 0);
});
test("conversion formulas and ROAS use explicit denominators without capping or dividing by zero", () => {
  assert.equal(ratio(200, 1000), 20);
  assert.equal(ratio(20, 200), 10);
  assert.equal(ratio(20, 1000), 2);
  assert.equal(ratio(5_000_000, 1_000_000), 500);
  assert.equal(ratio(0, 100), 0);
  assert.equal(ratio(100, 0), null);
  assert.equal(ratio(null, 100), null);
  assert.equal(ratio(100, null), null);
});
test("dashboard weights by audience totals and compares matched cohorts for partial records", () => {
  const course = (metrics: object): WebinarCourse => ({ id: "test", name: "강의", instructor_name: "강사", free_webinar_at: "2026-09-01T00:00:00Z", metrics: { ...emptyWebinarMetrics(), course_id: "test", version: 1, updated_at: "", ...metrics } });
  const result = summarizeWebinars([
    course({ group_chat_count: 100, live_start_count: 50, live_peak_count: 100, payment_count: 10, ad_spend: 100, revenue: 1000 }),
    course({ group_chat_count: 900, live_start_count: 90, live_peak_count: 180, payment_count: 9, ad_spend: 900, revenue: 900 }),
    course({ group_chat_count: 10000, revenue: 99999 }),
    { ...course({}), metrics: null },
  ]);
  assert.ok(Math.abs(result.ratios[0].value! - 28) < 1e-10); // Peak totals: 280 / 1,000, excluding the incomplete course's 10,000.
  assert.equal(result.ratios[0].count, 2);
  assert.equal(result.ratios[1].value, 19 / 280 * 100);
  assert.equal(result.ratios[3].value, 190);
  assert.equal(result.totals.revenue, 101899);
  assert.equal(result.entered, 3);
  assert.equal(summarizeWebinars([]).totals.ad_spend, null);
  assert.equal(summarizeWebinars([]).ratios[0].value, null);
});

test("live-to-payment conversion requires peak audience and never falls back to starting audience", () => {
  const course = (metrics: object): WebinarCourse => ({ id: "test", name: "강의", instructor_name: "강사", free_webinar_at: "2026-09-01T00:00:00Z", metrics: { ...emptyWebinarMetrics(), course_id: "test", version: 1, updated_at: "", ...metrics } });
  const conversion = (courses: WebinarCourse[]) => summarizeWebinars(courses).ratios.find(item => item.key === "liveToPayment")!;
  assert.equal(conversion([course({ live_start_count: 40, live_peak_count: 100, payment_count: 20 })]).value, 20);
  assert.equal(conversion([course({ live_peak_count: 200, payment_count: 20 })]).value, 10);
  assert.equal(conversion([course({ live_start_count: 100, payment_count: 10 })]).value, null);
  assert.equal(conversion([course({ live_peak_count: 0, payment_count: 0 })]).value, null);
  const combined = conversion([course({ live_start_count: 40, live_peak_count: 100, payment_count: 20 }), course({ live_peak_count: 200, payment_count: 20 }), course({ live_start_count: 100, payment_count: 10 })]);
  assert.equal(combined.count, 2);
  assert.equal(combined.value, 40 / 300 * 100);
});

test("chat-to-live conversion uses peak audience, preserving missing and zero", () => {
  const course = (metrics: object): WebinarCourse => ({ id: "test", name: "강의", instructor_name: "강사", free_webinar_at: "2026-09-01T00:00:00Z", metrics: { ...emptyWebinarMetrics(), course_id: "test", version: 1, updated_at: "", ...metrics } });
  const conversion = (courses: WebinarCourse[]) => summarizeWebinars(courses).ratios.find(item => item.key === "chatToLive")!;
  assert.equal(conversion([course({ group_chat_count: 1000, live_start_count: 200, live_peak_count: 300, live_end_count: 150 })]).value, 30);
  assert.equal(conversion([course({ group_chat_count: 100, live_peak_count: 50 })]).value, 50);
  assert.equal(conversion([course({ group_chat_count: 100, live_start_count: 50, live_end_count: 20 })]).value, null);
  assert.equal(conversion([course({ group_chat_count: 100, live_peak_count: 0 })]).value, 0);
  assert.equal(conversion([course({ group_chat_count: 0, live_peak_count: 50 })]).value, null);
  const combined = conversion([course({ group_chat_count: 1000, live_peak_count: 300 }), course({ group_chat_count: 100, live_start_count: 50 })]);
  assert.equal(combined.count, 1);
  assert.equal(combined.value, 30);
});
