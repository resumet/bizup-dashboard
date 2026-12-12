import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { getChatRoomFormQuestions } from "./chat-room-form-script";
import { buildChatRoomFormWebAppScript } from "./chat-room-form-web-app";

const secret = "test-only-key-for-web-app-authentication";
const courseId = "6473f4b3-c66a-4533-97ed-c42c20ab6611";

function signed(payload: unknown, key = secret) {
  const message = JSON.stringify(payload);
  return { payload: message, signature: createHmac("sha256", key).update(message, "utf8").digest("hex") };
}

test("브라우저로 배포 주소를 열면 연결 키나 Google 파일에 접근하지 않고 상태를 표시한다", () => {
  const output = runInNewContext(buildChatRoomFormWebAppScript() + "\ndoGet()", {
    ContentService: { createTextOutput: (value: string) => value },
  });
  assert.equal(output, "비즈업 설문 웹 앱이 배포되어 있습니다.");
});

function webApp(properties = new Map([["BIZUP_FORM_SECRET", secret]]), services = {}) {
  const context = {
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (key: string) => properties.get(key) ?? null,
      setProperty: (key: string, value: string) => properties.set(key, value),
    }) },
    Utilities: {
      Charset: { UTF_8: "UTF-8" },
      computeHmacSha256Signature(message: string, key: string, encoding: string) {
        assert.equal(encoding, "UTF-8");
        return Array.from(new Int8Array(createHmac("sha256", key).update(message).digest()));
      },
    },
    ContentService: { MimeType: { JSON: "application/json" }, createTextOutput: (body: string) => ({
      setMimeType(type: string) { assert.equal(type, "application/json"); return body; },
    }) },
    console: { log() {}, error() {}, warn() {} },
    ...services,
  };
  const doPost = runInNewContext(buildChatRoomFormWebAppScript() + "\ndoPost", context);
  return (envelope: unknown) => JSON.parse(doPost({ postData: { contents: JSON.stringify(envelope) } }));
}

test("웹 앱은 서명이 맞는 최신 연결 확인에만 응답하고 잘못된 요청에는 파일을 만들지 않는다", () => {
  let lockRequests = 0;
  const post = webApp(undefined, { LockService: { getScriptLock() { lockRequests++; } } });
  const ping = { action: "ping", timestamp: Date.now() };
  const good = signed(ping);
  assert.deepEqual(post(good), { ok: true });
  for (const invalid of [
    signed(ping, "wrong-secret"),
    { ...good, payload: good.payload.replace("ping", "generate") },
    signed({ ...ping, timestamp: Date.now() - 301_000 }),
    signed({ ...ping, timestamp: Date.now() + 301_000 }),
  ]) assert.deepEqual(post(invalid), { ok: false, code: "UNAUTHORIZED" });
  assert.deepEqual(webApp(new Map())(good), { ok: false, code: "UNAUTHORIZED" });
  assert.deepEqual(post(signed({ ...ping, action: "generate", courseId })), { ok: false, code: "INVALID_REQUEST" });
  assert.equal(lockRequests, 0);
});

test("공용 스크립트는 강의마다 폼과 시트를 하나씩 만들고 재요청에 같은 링크와 최초 안내문을 돌려준다", () => {
  let lockHeld = false;
  const forms = new Map<string, ReturnType<typeof newForm>>();
  const sheets = new Map<string, ReturnType<typeof newSheet>>();
  function newForm(formId: string, title: string) {
    let description = "";
    let destinationId = "";
    const item = {
      setTitle() { return this; }, setRequired() { return this; }, setHelpText() {}, setChoiceValues() {},
    };
    return {
      getId: () => formId, getTitle: () => title, getDestinationId: () => destinationId,
      getPublishedUrl: () => "https://docs.google.com/forms/d/e/" + formId + "/viewform",
      shortenFormUrl: () => "https://forms.gle/" + formId,
      getDescription: () => description,
      setDescription(value: string) { description = value; },
      setDestination(_type: string, id: string) { destinationId = id; },
      getItems: () => [], addTextItem: () => item, addCheckboxItem: () => item,
      setCollectEmail() {}, setPublishingSummary() {}, setPublished() {}, setAcceptingResponses() {},
    };
  }
  function newSheet(id: string) {
    return { getId: () => id, getFormUrl: () => null, getUrl: () => "https://docs.google.com/spreadsheets/d/" + id + "/edit" };
  }
  const post = webApp(undefined, {
    LockService: { getScriptLock: () => ({
      waitLock() { assert.equal(lockHeld, false); lockHeld = true; },
      releaseLock() { assert.equal(lockHeld, true); lockHeld = false; },
    }) },
    FormApp: {
      ItemType: { TEXT: "TEXT", CHECKBOX: "CHECKBOX" }, DestinationType: { SPREADSHEET: "SPREADSHEET" },
      openById: (id: string) => forms.get(id), create(title: string, published: boolean) {
        assert.equal(lockHeld, true);
        assert.equal(published, false);
        const form = newForm("form" + (forms.size + 1), title);
        forms.set(form.getId(), form);
        return form;
      },
    },
    SpreadsheetApp: {
      openById: (id: string) => sheets.get(id), create() {
        assert.equal(lockHeld, true);
        const sheet = newSheet("sheet" + (sheets.size + 1));
        sheets.set(sheet.getId(), sheet);
        return sheet;
      },
    },
  });
  const request = { action: "generate", timestamp: Date.now(), courseId, title: "수익화 사전질문", description: "강의 첫 안내문 🌿\n둘째 줄",
    questions: getChatRoomFormQuestions("수익화") };
  const first = post(signed(request));
  assert.deepEqual(first, {
    ok: true, respondentUrl: "https://docs.google.com/forms/d/e/form1/viewform", shortRespondentUrl: "https://forms.gle/form1",
    responseSheetUrl: "https://docs.google.com/spreadsheets/d/sheet1/edit", formTitle: request.title, formIntroduction: request.description,
  });
  assert.deepEqual(post(signed({ ...request, title: "다른 제목", description: "뒤에 들어온 다른 안내문" })), first);
  const other = post(signed({ ...request, courseId: "fd3537d1-2683-4c97-81e2-62c32e6b1003" }));
  assert.equal(other.ok, true);
  assert.notEqual(other.shortRespondentUrl, first.shortRespondentUrl);
  assert.notEqual(other.responseSheetUrl, first.responseSheetUrl);
  assert.equal(forms.size, 2);
  assert.equal(sheets.size, 2);
  assert.equal(lockHeld, false);
});
