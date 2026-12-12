import assert from "node:assert/strict";
import test from "node:test";
import { buildChatRoomFormPrompt, buildChatRoomNotice } from "./chat-room-notice";
import { getChatRoomFormQuestions } from "./chat-room-form-script";

const course = {
  courseName: "인스타그램으로 숏폼수익화 노하우",
  webinarAt: "2026-12-14T10:30:00Z",
  registrationUrl: "https://m.site.naver.com/test",
  questionFormUrl: "https://forms.gle/test",
  highlights: "✔ 첫 고객을 찾는 방법\r\n\r\n  계약 조건 정리하기 ",
};

test("안내문은 강의의 신청 링크와 참가자용 질문 폼, 한국 시간, 공개할 내용을 삽입한다", () => {
  const text = buildChatRoomNotice(course);
  assert.ok(text.startsWith("12월 14일(월) 저녁 7시 30분\n인스타그램으로 숏폼수익화 노하우 소통 공지방에 오신 걸 환영합니다! ✨"));
  assert.ok(text.includes("✅무료특강 신청\n\nhttps://m.site.naver.com/test"));
  assert.ok(text.includes("사전 질문 접수\n특강에서 궁금한 내용을 미리 남겨주세요.\n\nhttps://forms.gle/test"));
  assert.ok(text.includes("이번 특강에서 공개합니다\n\n✔ 첫 고객을 찾는 방법\n\n✔ 계약 조건 정리하기"));
  assert.ok(text.includes("⏰ 특강 일정\n12월 14일(월) 저녁 7시 30분"));
  assert.ok(text.includes("입장 링크\n강의 당일 저녁 7시 20분\n이 톡방에서만 공개합니다."));
  assert.ok(text.endsWith("실행할 분만 오세요."));
});

test("자정 직후 시작하는 웨비나는 한국 시간으로 전날 링크 공개를 안내한다", () => {
  const text = buildChatRoomNotice({ ...course, webinarAt: "2026-12-14T15:05:00Z" });
  assert.ok(text.startsWith("12월 15일(화) 오전 12시 5분"));
  assert.ok(text.includes("강의 전날 밤 11시 55분"));
});

test("일정·링크 미입력 시 미리보기에서 보완할 자리를 표시하고 예시 강의의 주제를 가져오지 않는다", () => {
  for (const webinarAt of [null, "일정 미정"]) {
    const text = buildChatRoomNotice({ courseName: "회계 입문", registrationUrl: "", questionFormUrl: "", webinarAt, highlights: " \n " });
    assert.ok(text.startsWith("[특강 일정]\n회계 입문"));
    assert.ok(text.includes("[무료특강 신청 링크]"));
    assert.ok(text.includes("[사전질문 설문 링크]"));
    assert.ok(text.includes("강의 시작 10분 전"));
    assert.doesNotMatch(text, /이번 특강에서 공개합니다|인스타그램|NaN|Invalid Date/u);
  }
});

test("프롬프트는 참가자용 원본·단축 주소와 운영자용 응답 시트 주소를 구분한다", () => {
  const intro = "운영자가 수정한 안내문\n\n두 번째 단락입니다.";
  const formTitle = "웨비나에서 꼭 묻고 싶은 질문";
  const prompt = buildChatRoomFormPrompt({ ...course, formIntroduction: intro, formTitle });
  assert.ok(prompt.includes(formTitle));
  for (const text of [course.courseName, intro, "선택·단답형", "필수·단답형", "필수·체크박스", "전화번호 문항은 제외", "form.setDestination(FormApp.DestinationType.SPREADSHEET, sheet.getId())", "form.getPublishedUrl()", "sheet.getUrl()", "재사용", "시험 응답"]) {
    assert.ok(prompt.includes(text), text);
  }
  assert.ok(prompt.includes("form.shortenFormUrl(respondentUrl)"));
  assert.ok(prompt.includes("{ respondentUrl, shortRespondentUrl, responseSheetUrl }"));
  assert.ok(prompt.includes("단축에 실패하면 경고"));
  let previous = -1;
  for (const { title, helpText, choices } of getChatRoomFormQuestions(course.courseName)) {
    const index = prompt.indexOf(`- ${title} (`);
    assert.ok(index > previous, title);
    previous = index;
    if (helpText) assert.ok(prompt.includes(helpText));
    if (choices) assert.ok(prompt.includes(choices.join(", ")));
  }
  assert.doesNotMatch(prompt, /https?:\/\/|단톡방 닉네임|무료특강 일정/u);
});
