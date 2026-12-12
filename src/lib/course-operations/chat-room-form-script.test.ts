import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { buildChatRoomFormScript, buildDefaultChatRoomFormIntroduction, getChatRoomFormQuestions } from "./chat-room-form-script";

test("참고 설문의 순서·필수 여부·연령대 선택지를 따르고 연락처 수집을 제외한다", () => {
  const questions = getChatRoomFormQuestions("수익화");
  assert.deepEqual(questions.map(({ title, type, required }) => [title, type, required]), [
    ["이름", "text", false], ["현재 직업은 무엇인가요?", "text", true],
    ["연령대를 선택해 주세요.", "checkbox", true], ["현재 하고 있는 부업이 있나요?", "text", true],
    ["‘수익화’에 대해 무엇이 궁금하신가요?", "text", true], ["개인정보 수집 및 이용에 동의하시나요?", "checkbox", true],
  ]);
  assert.deepEqual(questions[2].choices, ["10대", "20대", "30대", "40대", "50대", "60대", "70대 이상"]);
  assert.deepEqual(questions[5].choices, ["네"]);
  assert.match(questions[5].helpText ?? "", /수집일로부터 1년.*철회하면 지체 없이 파기/u);
  assert.doesNotMatch(JSON.stringify(questions), /전화|연락처|이메일|문자/u);
});

test("게시·단축 실패 후 기존 폼과 시트를 재사용하고 참가자 원본·단축 주소를 구분해 돌려준다", () => {
  const courseName = '특강 "1기"\n`예시` ${notCode}';
  const course = { courseId: "course-1", courseName, webinarAt: "2026-12-14T10:30:00Z" };
  const properties = new Map<string, string>();
  type SavedItem = { title: string; type: string; required: boolean; helpText: string; choices: string[] };
  const items: SavedItem[] = [];
  const messages: string[] = [];
  const warnings: string[] = [];
  const respondentUrl = "https://docs.google.com/forms/d/e/public-id/viewform";
  const shortRespondentUrl = "https://forms.gle/public-short-id";
  let shortenerAvailable = false;
  const shorteningRequests: string[] = [];
  let forms = 0, sheets = 0, links = 0, publishAttempts = 0, unlocks = 0;
  let destinationId: string | null = null;
  let description = "";
  function addItem(type: string) {
    const item = {
      title: "", type, required: false, helpText: "", choices: [] as string[],
      getTitle() { return this.title; },
      getType() { return this.type; },
      asTextItem() { assert.equal(type, "TEXT"); return this; },
      asCheckboxItem() { assert.equal(type, "CHECKBOX"); return this; },
      setTitle(title: string) { this.title = title; return this; },
      setRequired(required: boolean) { this.required = required; return this; },
      setHelpText(helpText: string) { this.helpText = helpText; return this; },
      setChoiceValues(choices: string[]) { this.choices = Array.from(choices); return this; },
    };
    items.push(item);
    return item;
  }
  const form = {
    getId: () => "form-id",
    getDestinationId: () => destinationId,
    getPublishedUrl: () => respondentUrl,
    shortenFormUrl(url: string) {
      shorteningRequests.push(url);
      if (!shortenerAvailable) throw new Error("일시적인 주소 단축 실패");
      return shortRespondentUrl;
    },
    setDescription(value: string) { description = value; },
    setCollectEmail(value: boolean) { assert.equal(value, false); },
    setPublishingSummary(value: boolean) { assert.equal(value, false); },
    getItems: () => items.slice(),
    addTextItem: () => addItem("TEXT"),
    addCheckboxItem: () => addItem("CHECKBOX"),
    setDestination(type: string, id: string) { assert.equal(type, "SPREADSHEET"); links++; destinationId = id; },
    setAcceptingResponses(value: boolean) { assert.equal(value, true); assert.ok(publishAttempts > 1); },
    setPublished(value: boolean) {
      assert.equal(value, true);
      assert.equal(destinationId, "sheet-id");
      if (++publishAttempts === 1) throw new Error("일시적인 게시 실패");
    },
  };
  const sheet = {
    getId: () => "sheet-id",
    getUrl: () => "https://docs.google.com/spreadsheets/d/sheet-id/edit",
    getFormUrl: () => destinationId ? "https://docs.google.com/forms/d/form-id/edit" : null,
  };
  const services = {
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() { unlocks++; } }) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (key: string) => properties.get(key) ?? null,
      setProperty: (key: string, value: string) => properties.set(key, value),
    }) },
    FormApp: {
      create(title: string, published: boolean) {
        assert.equal(title, courseName + " 사전질문");
        assert.equal(published, false);
        forms++;
        return form;
      },
      openById(id: string) { assert.equal(id, "form-id"); return form; },
      ItemType: { TEXT: "TEXT", CHECKBOX: "CHECKBOX" },
      DestinationType: { SPREADSHEET: "SPREADSHEET" },
    },
    SpreadsheetApp: {
      create() { sheets++; return sheet; },
      openById(id: string) { assert.equal(id, "sheet-id"); return sheet; },
    },
    console: {
      log: (value: string) => messages.push(value),
      warn: (value: string) => warnings.push(value),
    },
  };
  const run = (formIntroduction?: string) => runInNewContext(
    buildChatRoomFormScript({ ...course, formIntroduction }) + "\ncreateChatRoomForm();", services);
  assert.throws(run, /일시적인 게시 실패/);
  assert.deepEqual(messages, []);
  const fallback = run();
  assert.deepEqual(shorteningRequests, [respondentUrl]);
  assert.deepEqual({ ...fallback }, { respondentUrl, shortRespondentUrl: null, responseSheetUrl: sheet.getUrl() });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /다시|재실행|재시도/u);
  const originalLog = "참가자용 설문 원본 주소 · " + respondentUrl;
  const sheetLog = "운영자용 응답 시트 · " + sheet.getUrl();
  assert.deepEqual(messages.toSorted(), [originalLog, sheetLog].toSorted());
  assert.equal(description, buildDefaultChatRoomFormIntroduction(course));
  assert.deepEqual(items.map(({ type, title, required, helpText, choices }) => ({ type, title, required, helpText, choices })),
    getChatRoomFormQuestions(courseName).map(q => ({ type: q.type.toUpperCase(), title: q.title,
      required: q.required, helpText: q.helpText || "", choices: q.choices || [] })));
  const edited = '수정한 "문장"입니다.\n\n줄바꿈과 `${서식}`도 그대로 표시합니다.';
  items[0].title = "Google에서 바꾼 이름 문항";
  messages.length = 0;
  shortenerAvailable = true;
  const result = run(edited);
  assert.deepEqual(shorteningRequests, [respondentUrl, respondentUrl]);
  assert.deepEqual({ ...result }, { respondentUrl, shortRespondentUrl, responseSheetUrl: sheet.getUrl() });
  assert.equal(warnings.length, 1);
  assert.deepEqual(messages.toSorted(),
    [originalLog, "참가자용 설문 단축 주소 · " + shortRespondentUrl, sheetLog].toSorted());
  assert.equal(description, edited);
  assert.equal(items[0].title, "Google에서 바꾼 이름 문항");
  assert.equal(items.length, 6);
  assert.deepEqual({ forms, sheets, links, publishAttempts, unlocks }, { forms: 1, sheets: 1, links: 1, publishAttempts: 2, unlocks: 3 });
});

test("기본 안내문은 강사와 강의별 일정을 사용하고 특정 강의의 추첨 혜택을 복사하지 않는다", () => {
  const course = { courseName: "재무 입문", instructorName: "김선생", webinarAt: "2026-12-14T15:05:00Z" };
  const intro = buildDefaultChatRoomFormIntroduction(course);
  assert.match(intro, /김선생 강사/u);
  assert.match(intro, /재무 입문/u);
  assert.match(intro, /2026년 12월 15일\(화\) 00:05/u);
  assert.doesNotMatch(intro, /스타벅스|기프티콘|인스타그램|숏폼/u);
  for (const webinarAt of [null, "미정"]) {
    const unscheduled = buildDefaultChatRoomFormIntroduction({ ...course, webinarAt, instructorName: null });
    assert.doesNotMatch(unscheduled, /특강 일정|Invalid Date|null|강사입니다/u);
  }
});
