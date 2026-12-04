import assert from "node:assert/strict";
import test from "node:test";
import { generateCoursePhrase, variableError, type PhraseBinding, type PhraseCourse } from "./model";

const course: PhraseCourse = {
  id: "c", cohort: "1", name: "AI 수업", instructor_name: "김강사", pre_question_form_link: "https://example.test/form?a=$&",
  starts_at: "2026-12-06T15:00:00Z", free_webinar_at: null, free_kakao_room_1_link: null,
  landing_page_link: null, basic_payment_page_link: null, course_viewing_link: null,
};
test("반복 변수와 이모지, 여러 줄, 링크의 특수문자를 보존한다", () => {
  const preview = generateCoursePhrase("🎁 #{강사명} · #{강의명}\n\n#{설문폼주소}\n#{강사명} 👩‍🏫", course);
  assert.equal(preview.text, "🎁 김강사 · AI 수업\n\nhttps://example.test/form?a=$&\n김강사 👩‍🏫");
  assert.deepEqual(preview.rows.map(row => row.name), ["강사명", "강의명", "설문폼주소"]);
  assert.ok(preview.complete);
  assert.equal(generateCoursePhrase("그대로 🌷",course).text, "그대로 🌷");
  assert.match(generateCoursePhrase("#{개강일}",course).text, /2026.*12.*7/);
});
test("사용자 정의 변수를 허용하고 비어 있거나 잘못 닫힌 이름을 거부한다", () => {
  assert.equal(variableError("#{링크} #{이름} #{constructor}"), "");
  for (const text of ["#{강사명", "#{}", "#{ }", "#{중첩#{강사명}}"]) assert.ok(variableError(text));
});
test("연결되지 않은 변수는 미리보기에 남고 연결된 변수는 바로 치환된다", () => {
  const body = "#{강사명} #{링크} #{이름} #{constructor}";
  const bindings = new Map<string, PhraseBinding>([["링크", { field: "설문폼주소" }], ["이름", { manual: "최#{강사명}" }]]);
  const preview = generateCoursePhrase(body, course, bindings);
  assert.equal(preview.text, "김강사 https://example.test/form?a=$& 최#{강사명} #{constructor}");
  assert.equal(preview.complete, false);
  bindings.set("constructor", { manual: "안녕하세요" });
  assert.equal(generateCoursePhrase(body, course, bindings).complete, true);
  assert.equal(generateCoursePhrase("#{링크}", { ...course, pre_question_form_link: null }, bindings).text, "#{링크}");
  assert.equal(generateCoursePhrase("#{강사명}").text, "#{강사명}");
  assert.equal(generateCoursePhrase("안녕하세요").complete, true);
});

test("같은 일반 문구와 연속·반복 변수의 강조 범위를 구분한다", () => {
  const body = "김강사\n#{강사명}#{이름}#{강사명}!";
  const { parts, text } = generateCoursePhrase(body, course);
  assert.deepEqual(parts, [
    "김강사\n",
    { offset: 4, token: "#{강사명}", replacement: "김강사" },
    { offset: 10, token: "#{이름}", replacement: undefined },
    { offset: 15, token: "#{강사명}", replacement: "김강사" },
    "!",
  ]);
  assert.equal(text, "김강사\n김강사#{이름}김강사!");
});
