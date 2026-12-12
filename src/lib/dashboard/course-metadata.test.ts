import assert from "node:assert/strict";
import test from "node:test";

import { dashboardSearchCourses, formatDashboardCohort, formatDashboardWebinarDate } from "./course-metadata";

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
