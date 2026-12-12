import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { buildChatRoomFormScript } from "./chat-room-form-script";

test("사전질문 생성 코드는 중단된 게시를 재시도하고 실제 연결된 시트와 응답자 주소를 반환한다", () => {
  const courseName = '특강 "1기"\n`예시` ${notCode}';
  const script = buildChatRoomFormScript({ courseId: "course-1", courseName, webinarAt: "2026-12-14T10:30:00Z" });
  const properties = new Map<string, string>();
  const items = new Map<string, { title: string; required: boolean }>();
  const messages: string[] = [];
  let forms = 0, sheets = 0, links = 0, publishAttempts = 0, unlocks = 0;
  let destinationId: string | null = null;
  let description = "";
  function addItem(type: string) {
    assert.equal(items.has(type), false);
    const item = {
      title: "", required: false,
      asTextItem() { return this; },
      asParagraphTextItem() { return this; },
      setTitle(title: string) { this.title = title; return this; },
      setRequired(required: boolean) { this.required = required; return this; },
    };
    items.set(type, item);
    return item;
  }
  const form = {
    getId: () => "form-id",
    getDestinationId: () => destinationId,
    getPublishedUrl: () => "https://docs.google.com/forms/d/e/public-id/viewform",
    setDescription(value: string) { description = value; },
    setCollectEmail(value: boolean) { assert.equal(value, false); },
    setPublishingSummary(value: boolean) { assert.equal(value, false); },
    getItems: (type: string) => items.has(type) ? [items.get(type)] : [],
    addTextItem: () => addItem("TEXT"),
    addParagraphTextItem: () => addItem("PARAGRAPH_TEXT"),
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
      ItemType: { TEXT: "TEXT", PARAGRAPH_TEXT: "PARAGRAPH_TEXT" },
      DestinationType: { SPREADSHEET: "SPREADSHEET" },
    },
    SpreadsheetApp: {
      create() { sheets++; return sheet; },
      openById(id: string) { assert.equal(id, "sheet-id"); return sheet; },
    },
    console: { log: (value: string) => messages.push(value) },
  };
  const run = () => runInNewContext(script + "\ncreateChatRoomForm();", services);
  assert.throws(run, /일시적인 게시 실패/);
  assert.deepEqual(messages, []);
  run();
  run();
  assert.deepEqual({ forms, sheets, links, publishAttempts, unlocks }, { forms: 1, sheets: 1, links: 1, publishAttempts: 2, unlocks: 3 });
  assert.match(description, /2026-12-14 19:30/);
  assert.equal(items.get("TEXT")?.required, false);
  assert.equal(items.get("PARAGRAPH_TEXT")?.required, true);
  const urls = ["사전질문 폼 · " + form.getPublishedUrl(), "응답 시트 · " + sheet.getUrl()];
  assert.deepEqual(messages, [...urls, ...urls]);
});

test("미정인 일시는 Google 설문지에서 생략한다", () => {
  const script = buildChatRoomFormScript({ courseId: "course-2", courseName: "무료특강", webinarAt: null });
  assert.doesNotMatch(script, /특강 일정|Invalid Date/);
});
