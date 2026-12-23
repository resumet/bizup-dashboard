import test from "node:test";
import assert from "node:assert/strict";
import { answersPreviewId, surveyMetadata } from "./survey-preview";

test("사전질문·답변지의 설명과 공유 이미지에 강의 정보를 사용한다", () => {
  const course = { name: "실전 수업", instructor_name: "김하늘" };
  const image = "https://example.org/course.webp";
  for (const kind of ["form", "answers"] as const) {
    const data = surveyMetadata(kind, course, image);
    const expected = kind === "form"
      ? "김하늘 강사님의 실전 수업 신청하신 분들은 꼭 작성해주세요. 강사님이 직접 답해주십니다."
      : "김하늘 강사님의 실전 수업 사전질문 답변지";
    assert.equal(data.description, expected);
    assert.equal(data.openGraph?.description, expected);
    assert.deepEqual(data.openGraph?.images, [image]);
    assert.deepEqual(data.robots, { index: false, follow: false });
  }
  const missing = surveyMetadata("answers", { name: "특강", instructor_name: null });
  assert.equal(missing.description, "특강 사전질문 답변지");
  assert.deepEqual(missing.openGraph?.images, []);
});

test("답안지 미리보기는 링크 수집기만 분리하고 카카오톡 내장 브라우저는 로그인 경로를 유지한다", () => {
  const id = "b8856ace-45ca-4617-8d2d-2cf9ea374bd4";
  const path = "/services/course-operations/" + id + "/chat-room-info/responses";
  for (const agent of ["kakaotalk-scrap/1.0", "facebookexternalhit/1.1", "KakaoBot", "Slackbot-LinkExpanding"]) {
    assert.equal(answersPreviewId(path, agent), id);
    assert.equal(answersPreviewId(path + "/download", agent), null);
    assert.equal(answersPreviewId(path.replace("/services/", "/api/"), agent), null);
  }
  for (const agent of ["Mozilla/5.0 KAKAOTALK 11.1", "Chrome", ""]) {
    assert.equal(answersPreviewId(path, agent), null);
  }
});
