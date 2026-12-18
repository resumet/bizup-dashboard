import assert from "node:assert/strict";
import test from "node:test";

import { filterDashboardCourses, filterDashboardMenus } from "./menu-search";

test("새 메뉴명과 기존 메뉴명 모두 같은 메뉴를 추천한다", () => {
  assert.equal(filterDashboardMenus("인스타그램")[0]?.href, "/services/instagram-management");
  assert.equal(filterDashboardMenus("강사 출연 유튜브")[0]?.href, "/services/youtube-management");
  assert.equal(filterDashboardMenus("유튜브 출연 관리")[0]?.href, "/services/youtube-management");
  assert.deepEqual(filterDashboardMenus("콘텐츠 관리").map(({ href }) => href), [
    "/services/instagram-management",
    "/services/youtube-management",
  ]);
  assert.equal(filterDashboardMenus("강의 WBS")[0]?.href, "/services/course-wbs");
});

test("업무 관리 허브와 강의 일정 플래너를 새 위치로 추천한다", () => {
  assert.ok(!filterDashboardMenus("업무 관리").some(item => item.href === "/services/work-management"));
  const result = filterDashboardMenus("강의 일정 플래너")[0];

  assert.equal(result?.href, "/services/course-schedule-planner");
  assert.equal(result?.group, "업무 관리");
});

test("기타의 도구 허브와 영상 대본 추출을 추천한다", () => {
  const hub = filterDashboardMenus("업무 도구")[0];
  const transcription = filterDashboardMenus("영상 대본 추출")[0];

  assert.equal(hub?.href, "/services/tools");
  assert.equal(hub?.group, "기타");
  assert.equal(transcription?.href, "/extras");
  assert.equal(transcription?.group, "유용한 도구들");
});

test("수강생 및 메시지 관리와 하위 메뉴를 추천한다", () => {
  const hub = filterDashboardMenus("수강생 관리")[0];
  const result = filterDashboardMenus("수강생 관리 및 정산")[0];

  assert.equal(hub?.href, "/services/student-management");
  assert.equal(hub?.group, "명단 · 메시지");
  assert.equal(result?.href, "/services/course-operations/students-settlements");
  assert.equal(result?.group, "수강생 및 메시지 관리");
});

test("변경된 웨비나 메뉴명과 기존 검색어를 모두 지원한다", () => {
  assert.equal(filterDashboardMenus("웨비나진행 결과관리")[0]?.href, "/services/course-webinars");
  assert.equal(filterDashboardMenus("라이브 웨비나")[0]?.href, "/services/course-webinars");
});

test("제외된 메뉴는 이름과 별칭으로 검색되지 않는다", () => {
  const workJournalResults = filterDashboardMenus("업무일지").map(
    ({ href }) => href,
  );
  assert.deepEqual(workJournalResults, []);
  assert.equal(filterDashboardMenus("공통문구")[0]?.href,"/services/tools/links/phrases");
  for (const term of ["근태","안내 문서","안내 페이지","비품 신청","팀 업무","알림톡","계약서"]) assert.deepEqual(filterDashboardMenus(term),[]);
});

test("출장보고서를 업무 관리 하위 메뉴로 추천한다", () => {
  const report = filterDashboardMenus("출장 비용")[0];
  assert.equal(report?.href, "/services/business-trip-reports");
  assert.equal(report?.group, "업무 관리");
});

test("기타의 보고서 메뉴와 종료 강의의 결과 보고서를 찾을 수 있다", () => {
  assert.ok(filterDashboardMenus("보고서").some(item => item.group === "기타" && item.href === "/services/reports"));
  for (const query of ["결과 보고서", "종료보고서", "웨비나 결과", "데이터 분석"]) {
    const result = filterDashboardMenus(query)[0];
    assert.equal(result?.group, "데이터 분석");
    assert.equal(result?.href, "/services/reports/results");
  }
});

test("강의별 매출 검색으로 매출 보고서를 열 수 있다", () => {
  for (const query of ["매출 보고서", "강의별 매출"]) {
    assert.equal(filterDashboardMenus(query)[0]?.href, "/services/reports/sales");
  }
});

test("새 광고 메뉴명과 기존 검색어를 지원하고 입출금 장부는 관리자로 분류한다", () => {
  assert.deepEqual(filterDashboardMenus("퍼포먼스 광고").map(({ label, href }) => [label, href]), [
    ["광고대시보드", "/services/ad-dashboard"], ["내부광고", "/services/ad-performance"], ["외부광고", "/services/external-marketing"],
  ]);
  assert.deepEqual(filterDashboardMenus("성과기록").map(({ label }) => label), ["내부광고", "외부광고"]);
  assert.equal(filterDashboardMenus("외부광고 성과기록")[0]?.href, "/services/external-marketing");
  assert.equal(filterDashboardMenus("외부 마케팅")[0]?.href, "/services/external-marketing");
  assert.equal(filterDashboardMenus("내부광고 성과기록")[0]?.href, "/services/ad-performance");
  assert.ok(filterDashboardMenus("광고성과").some(({ href }) => href === "/services/ad-performance"));
  assert.equal(filterDashboardMenus("입출금 장부")[0]?.group, "관리자");
});

test("유튜브 채널 관리와 유용한 도구들은 기타로 분류한다", () => {
  assert.equal(filterDashboardMenus("유튜브 채널 관리")[0]?.group, "유용한 도구들");
  assert.equal(filterDashboardMenus("유튜브 라이브 레코더")[0]?.href, "/services/tools");
  assert.equal(filterDashboardMenus("웨비나 녹화")[0]?.group, "유용한 도구들");
  assert.equal(filterDashboardMenus("카카오톡 태그 자동 관리자")[0]?.href, "/services/tools");
  assert.equal(filterDashboardMenus("카카오 오픈채팅")[0]?.group, "유용한 도구들");
  assert.equal(filterDashboardMenus("업무 도구")[0]?.group, "기타");
  assert.equal(filterDashboardMenus("유용한 도구들")[0]?.href, "/services/tools");
});

test("관리자가 추가한 검색어로 메뉴를 추천한다", () => {
  const result = filterDashboardMenus("결제 확인", {
    "/services/course-operations/students-settlements": ["결제 확인", "정산 대상"],
  });

  assert.deepEqual(result.map(({ href }) => href), ["/services/course-operations/students-settlements"]);
});

test("강사명과 강의명으로 강의를 검색한다", () => {
  const courses = [
    { id: "a", name: "마케팅 실전", instructor: "김선아", cohort: "1기", webinarDate: "2026년 11월 1일", status: "ongoing" as const },
    { id: "b", name: "브랜딩 기초", instructor: "신예영", cohort: "2기", webinarDate: "2026년 12월 1일", status: "ongoing" as const },
  ];
  assert.deepEqual(filterDashboardCourses(courses, "김 선아").map(({ id }) => id), ["a"]);
  assert.deepEqual(filterDashboardCourses(courses, "브랜딩").map(({ id }) => id), ["b"]);
  assert.deepEqual(filterDashboardCourses(courses, "김선아 마케팅실").map(({ id }) => id), ["a"]);
  assert.deepEqual(filterDashboardCourses(courses, "마케팅 김선아").map(({ id }) => id), ["a"]);
  assert.deepEqual(filterDashboardCourses(courses, "신예영 마케팅"), []);
  assert.deepEqual(filterDashboardCourses(courses, "김선아마케팅실전").map(({ id }) => id), ["a"]);
});

test("강사 검색에서 진행중·준비중·종료 강의의 정렬 순서를 유지한다", () => {
  const courses = [
    { id: "ongoing-near", name: "진행 강의 1", instructor: "김선아", cohort: "1기", webinarDate: "2026년 11월 1일", status: "ongoing" as const },
    { id: "ongoing-far", name: "진행 강의 2", instructor: "김선아", cohort: "2기", webinarDate: "2026년 12월 1일", status: "ongoing" as const },
    { id: "preparing", name: "준비중 강의", instructor: "김선아", cohort: "4기", webinarDate: "2027년 1월 1일", status: "preparing" as const },
    { id: "completed", name: "종료 강의", instructor: "김선아", cohort: "3기", webinarDate: "2026년 10월 1일", status: "completed" as const },
  ];

  assert.deepEqual(filterDashboardCourses(courses, "김선아").map(({ id }) => id), [
    "ongoing-near",
    "ongoing-far",
    "preparing",
    "completed",
  ]);
});
