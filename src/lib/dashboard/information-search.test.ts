import assert from "node:assert/strict";
import test from "node:test";
import { courseQuestion, courseQuestions, calendarQuestion, matchesSubject } from "./information-search";

test("강사 호칭, 기수, 닉네임과 검색 목적을 구분한다", () => {
  const profile = courseQuestion("조은정 대표 강사 정보");
  assert.equal(profile?.subject, "조은정");
  assert.equal(profile?.topic.href("abc"), "/services/instructors/abc");
  const pay = courseQuestion("숏폼대행 2기 결제 링크");
  assert.equal(pay?.cohort, "2기");
  assert.equal(pay?.topic.column, "basic_payment_page_link");
  assert.ok(matchesSubject(pay!.subject, "AI 숏폼 대행 수익화"));
  assert.equal(courseQuestion("숏폼대행 결제 단축링크")?.topic.column, "payment_link");
  const channels = courseQuestion("이프로 유튜브 출연 채널 알려줘");
  assert.equal(channels?.subject, "이프로");
  assert.equal(channels?.topic.href("abc"), "/services/youtube-management/abc");
  assert.equal(courseQuestion("퍼널 강의 메타 광고 성과")?.subject, "퍼널");
  assert.equal(courseQuestion("그냥메모"), null);
});

test("기본 랜딩 약칭과 전체 이름이 같은 강사의 기본 랜딩페이지를 찾는다", () => {
  for (const query of ["조은정 기본 랜딩", "조은정 기본랜딩", "조은정 기본 랜딩페이지"]) {
    const intent = courseQuestion(query);
    assert.equal(intent?.subject, "조은정");
    assert.equal(intent?.topic.column, "landing_page_link");
    assert.equal(intent?.topic.label, "기본 랜딩페이지");
  }
  assert.equal(courseQuestion("조은정 광고 랜딩")?.topic.kind, "ad-landings");
});

test("팀 일정의 상대 기간은 한국 날짜의 월요일부터 계산한다", () => {
  assert.deepEqual(calendarQuestion("다음 주 팀 촬영 일정 알려줘", "2026-12-27"), {
    from: "2026-12-28", to: "2027-01-03", keyword: "촬영",
  });
});

test("부분 입력은 강사명을 유지하고 일치하는 모든 항목을 중복 없이 추천한다", () => {
  for (const query of ["조은정 무료단톡", "조은정 무료단톡방", "조은정 무료 단톡방"]) {
    const results = courseQuestions(query);
    assert.deepEqual(results.map(item => item.topic.column).sort(), ["free_kakao_room_1_link", "free_kakao_room_2_link"]);
    assert.ok(results.every(item => item.subject === "조은정"));
  }
  assert.equal(courseQuestion("조은정 무료단톡방 링크")?.topic.column, "free_kakao_room_1_link");
  assert.equal(courseQuestion("조은정 무료단톡방2")?.topic.column, "free_kakao_room_2_link");
  assert.equal(courseQuestion("조은정 기본 랜딩페이")?.subject, "조은정");
});
