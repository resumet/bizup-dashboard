import assert from "node:assert/strict";
import test from "node:test";
import { generateCoursePhrase, variableError, type PhraseCourse } from "./model";

const course: PhraseCourse = {
  id: "c", cohort: "1", name: "AI 수업", instructor_name: "김강사", pre_question_form_link: "https://example.test/form?a=$&",
  starts_at: "2026-12-06T15:00:00Z", free_webinar_at: null, free_kakao_room_1_link: null,
  landing_page_link: null, basic_payment_page_link: null, course_viewing_link: null,
};
test("반복 변수와 이모지, 여러 줄, 링크의 특수문자를 보존한다", () => {
  assert.deepEqual(generateCoursePhrase("🎁 #{강사명} · #{강의명}\n\n#{설문폼주소}\n#{강사명} 👩‍🏫", course), {
    text: "🎁 김강사 · AI 수업\n\nhttps://example.test/form?a=$&\n김강사 👩‍🏫", error: "",
  });
  assert.equal(generateCoursePhrase("그대로 🌷",course).text, "그대로 🌷");
  assert.match(generateCoursePhrase("#{개강일}",course).text, /2026.*12.*7/);
});
test("알 수 없는 변수·닫히지 않은 변수·강의의 누락값은 생성 결과에서 확인할 수 있다", () => {
  for (const text of ["#{미등록}", "#{constructor}", "#{강사명", "#{}", "#{중첩#{강사명}}"]) assert.ok(variableError(text));
  const missing = generateCoursePhrase("#{무료단톡방주소} #{무료단톡방주소} #{웨비나날짜}",course);
  assert.equal(missing.text,"");
  assert.match(missing.error,/무료단톡방주소, 웨비나날짜/);
});
