import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { getCourseMenuItems, getCourseNavigationItems } from "./course-menu";

test("공통 메뉴는 강의준비·강의진행·오가닉·수강생을 2단계로 묶고 상태 변경과 삭제를 마지막에 둔다", () => {
  const items = getCourseMenuItems("course/1");
  assert.deepEqual(items.map(item => "children" in item
    ? [item.label, item.children.map(child => child.label)]
    : item.label), [
    "강의 상세보기",
    ["강의준비", ["강사정보 받기", "강의정보 받기", "유료 상세페이지 만들기", "구글/국내매체 전용 랜딩 제작", "단톡방정보 생성", "웨비나 문자/알림 톡 준비", "강의별 해야 할 일"]],
    ["강의진행", ["통합 진행정보", "웨비나 정보/결과", "강의 출석부", "종료 보고서"]],
    ["오가닉", ["유튜브", "인스타"]],
    ["수강생", ["무료수강생 관리", "유료수강생 관리", "결제/주문내역 확인", "비용/정산내역 확인"]],
    "광고성과관리", "상태 변경", "삭제",
  ]);
  assert.deepEqual(items.filter(item => "href" in item && item.href === null).map(item => item.kind), ["status", "delete"]);
});

test("모든 바로가기는 메뉴 순서대로 해당 강의에 연결하고 종료 보고서는 열 때만 조회한다", () => {
  const links = getCourseNavigationItems("course/1");
  const detail = "/services/course-operations/course%2F1";
  assert.deepEqual(links.map(item => [item.kind, item.href]), [
    ["detail", detail], ["intake", "/services/instructor-intakes?courseId=course%2F1"],
    ["information", `${detail}/information`], ["paid-page", "/editor?courseId=course%2F1"], ["ad-landings", `${detail}/ad-landings`], ["chat-room-info", `${detail}/chat-room-info`], ["webinar-messages", `${detail}/webinar-messages`],
    ["wbs", "/services/course-wbs?courseId=course%2F1"],
    ["webinar-brief", `${detail}/webinar-brief`], ["webinar", "/services/course-webinars/course%2F1"], ["attendance", `${detail}/attendance`], ["closing-report", `${detail}/closing-report`],
    ["youtube", "/services/youtube-management/course%2F1"],
    ["instagram", "/services/instagram-management/course%2F1"], ["free-students", `${detail}/free-students`],
    ["students", "/services/course-operations/students-settlements/course%2F1?tab=paid-students"],
    ["orders", "/services/course-operations/students-settlements/course%2F1"],
    ["costs", "/services/course-operations/students-settlements/course%2F1?tab=costs"], ["ads", `${detail}/ad-performance`],
  ]);
  assert.deepEqual(links.filter(item => item.prefetch === false).map(item => item.kind), ["attendance", "closing-report"]);
});

test("검색·목록·상세는 화면별 메뉴 배열 없이 공통 렌더러를 사용한다", async () => {
  for (const path of [
    "src/components/dashboard/dashboard-course-options.tsx",
    "src/components/course-operations/course-list.tsx",
    "src/components/course-operations/course-extra-menu.tsx",
  ]) {
    const source = await readFile(path, "utf8");
    assert.match(source, /<CourseManagementMenu\s/);
    assert.doesNotMatch(source, /<DropdownMenuItem[\s>]/);
  }
  for (const path of [
    "src/components/course-operations/course-editor.tsx",
    "src/components/course-operations/course-header-actions.tsx",
    "src/components/work/instructor-course-search.tsx",
  ]) {
    const source = await readFile(path, "utf8");
    assert.match(source, /<CourseExtraMenu\s/);
    assert.doesNotMatch(source, /<DropdownMenuItem[\s>]/);
  }
});
