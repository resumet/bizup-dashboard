import assert from "node:assert/strict";
import test from "node:test";
import { calendarEvent, surveyLecture } from "./survey-kakao";

const course = { name: "테스트 특강", free_webinar_at: "2026-12-24T19:30:00+09:00",
  landing_page_link: "https://example.org/free", landing_page_qr_link: "https://bizup.im/abc1234",
  pre_question_form_link: "https://example.org/survey/private", answers: { name: "비공개" } };

test("특강 신청 링크와 한국 시간만 공유하고 설문 정보는 제외한다", () => {
  const lecture = surveyLecture(course);
  assert.equal(lecture.url, course.landing_page_qr_link);
  assert.equal(lecture.schedule, "2026-12-24 19:30 ~ 22:30 (한국 시간)");
  assert.doesNotMatch(JSON.stringify(lecture), /private|비공개/);
  assert.equal(surveyLecture({ ...course, landing_page_qr_link: null }).url, course.landing_page_link);
});

test("웨비나 시작부터 3시간 동안 톡캘린더 일정을 만들고 잘못된 시간은 거절한다", () => {
  const lecture = surveyLecture(course);
  assert.deepEqual(calendarEvent(lecture)?.time, { start_at: "2026-12-24T10:30:00Z", end_at: "2026-12-24T13:30:00Z", time_zone: "Asia/Seoul" });
  assert.match(surveyLecture({ ...course, free_webinar_at: "2026-12-24T23:00:00+09:00" }).schedule, /다음 날 02:00/);
  assert.equal(calendarEvent({ ...lecture, start: "" }), null);
  assert.equal(calendarEvent({ ...lecture, start: "2026-12-24T10:31:00Z" }), null);
});
