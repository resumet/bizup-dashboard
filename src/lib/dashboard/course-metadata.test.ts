import assert from "node:assert/strict";
import test from "node:test";

import { dashboardSearchCourses, formatDashboardCohort, formatDashboardWebinarDate, pastErpCourses } from "./course-metadata";

test("ERP는 한국 날짜 기준 어제까지 진행한 강의와 완료 강의를 최근순으로만 표시한다", () => {
  const row = (id: string, status: string, free_webinar_at: string | null) =>
    ({ id, status, free_webinar_at, instructor_name: "강사", cohort: "2", name: "강의" });
  const courses = pastErpCourses([
    row("old", "ongoing", "2026-11-01"), row("next", "ongoing", "2026-12-23"),
    row("today", "ongoing", "2026-12-21T15:00:00Z"), row("unknown", "completed", null),
    row("last", "completed", "2026-12-21T14:59:59Z"), row("encore", "encore", "2026-12-15"),
    row("cancel", "canceled", "2026-12-18"), row("hold", "on_hold", "2026-12-19"),
    row("prep", "preparing", "2026-12-14"),
  ], "2026-12-22");
  assert.deepEqual(courses.map(c => c.id), ["last", "encore", "old"]);
  assert.deepEqual(courses[0].range, { startDate: "2026-12-14", endDate: "2026-12-28" });
  assert.deepEqual(courses[2].range, { startDate: "2026-10-25", endDate: "2026-11-08" });
});

test("동일 강사의 기수별 ERP 기간은 한국 웨비나 날짜 전후 7일로 정한다", () => {
  const course = { name: "강의", instructor_name: "강사", status: "completed" };
  const courses = pastErpCourses([
    { ...course, id: "1", cohort: "1", free_webinar_at: "2024-02-29T15:00:00Z" },
    { ...course, id: "2", cohort: "2", free_webinar_at: "2025-12-31T15:00:00Z" },
  ], "2026-01-02");
  assert.deepEqual(courses.map(c => c.range), [
    { startDate: "2025-12-25", endDate: "2026-01-08" },
    { startDate: "2024-02-23", endDate: "2024-03-08" },
  ]);
});

test("통합 검색은 진행·완료 그룹 안에서 웨비나 정렬 순서를 유지하고 강의 정보를 표시한다", () => {
  const course = { name: "강의", instructor_name: "강사", cohort: "2", free_webinar_at: "2026-11-29" };
  const rows = ["completed", "on_hold", "ongoing", "ongoing", "canceled", "preparing"].map((status, index) => ({ ...course, id: String(index), status }));
  const results = dashboardSearchCourses(rows);
  assert.deepEqual(results.map(({ id }) => id), ["2", "3", "5", "0"]);
  assert.deepEqual(results[0], { id: "2", name: "강의", instructor: "강사", cohort: "2기", webinarDate: "2026년 11월 29일(일)", status: "ongoing" });
});

test("대시보드 웨비나 날짜를 한국 날짜와 요일로 표시한다", () => {
  assert.equal(formatDashboardWebinarDate("2026-11-29T19:30:00+09:00"), "2026년 11월 29일(일)");
  assert.equal(formatDashboardWebinarDate("2026-11-28T16:00:00Z"), "2026년 11월 29일(일)");
  assert.equal(formatDashboardWebinarDate(null), "—");
  assert.equal(formatDashboardWebinarDate("invalid"), "—");
});

test("대시보드 기수에 기 단위를 한 번만 붙인다", () => {
  assert.equal(formatDashboardCohort("1"), "1기");
  assert.equal(formatDashboardCohort(" 2기 "), "2기");
  assert.equal(formatDashboardCohort(""), "기수 미정");
});
