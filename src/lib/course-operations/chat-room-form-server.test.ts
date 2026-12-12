import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { generateCourseChatForm, pingCourseChatFormScript, validCourseChatFormScriptUrl } from "./chat-room-form-server";
import { getChatRoomFormQuestions } from "./chat-room-form-script";
import { chatRoomFormCreateSchema } from "./chat-room-info";

const config = { url: "https://script.google.com/macros/s/fixture_id/exec", secret: "test-key-".repeat(5) };
const course = { courseId: "2bc59ef6-734c-4c5d-a591-a69f2b233f43", courseName: "특강", formIntroduction: "안녕하세요.\n\n질문을 남겨 주세요." };
const output = {
  ok: true, respondentUrl: "https://docs.google.com/forms/d/e/demo-id/viewform",
  shortRespondentUrl: "https://forms.gle/fixture", responseSheetUrl: "https://docs.google.com/spreadsheets/d/demo-id/edit",
  formTitle: "특강 사전질문", formIntroduction: course.formIntroduction,
};

test("서명한 강의별 자료를 Google 웹 앱에 보내고 리디렉션 결과는 서명 없이 가져온다", async t => {
  const callback = "https://script.googleusercontent.com/macros/echo?user_content_key=fixture";
  const calls = t.mock.method(globalThis, "fetch", async (url: string | URL, init: RequestInit) => {
    if (String(url) === config.url) {
      assert.equal(init.method, "POST");
      assert.equal(init.redirect, "manual");
      const envelope = JSON.parse(String(init.body));
      assert.equal(envelope.signature, createHmac("sha256", config.secret).update(envelope.payload, "utf8").digest("hex"));
      const content = JSON.parse(envelope.payload);
      assert.equal(typeof content.timestamp, "number");
      assert.deepEqual(content, { action: "generate", timestamp: content.timestamp, title: "특강 사전질문",
        courseId: course.courseId, description: course.formIntroduction, questions: getChatRoomFormQuestions(course.courseName) });
      assert.ok(!String(init.body).includes(config.secret));
      return new Response(null, { status: 302, headers: { location: callback } });
    }
    assert.equal(String(url), callback);
    assert.equal(init.method, "GET");
    assert.equal(init.body, undefined);
    assert.equal(init.headers, undefined);
    assert.equal(init.redirect, "error");
    return Response.json(output);
  });
  const result = await generateCourseChatForm(config, course);
  assert.deepEqual(result, { formTitle: "특강 사전질문", formIntroduction: course.formIntroduction, links: {
    respondentUrl: output.respondentUrl, shortRespondentUrl: output.shortRespondentUrl, responseSheetUrl: output.responseSheetUrl,
  } });
  assert.equal(calls.mock.callCount(), 2);
});

test("허용한 웹 앱 주소와 응답 도메인만 호출하고 연결 확인에는 강의 내용을 넣지 않는다", async t => {
  assert.ok(validCourseChatFormScriptUrl(config.url));
  for (const bad of [config.url + "?test=1", config.url.replace("/exec", "/dev"), config.url.replace("script.google.com", "docs.google.com")]) {
    assert.equal(validCourseChatFormScriptUrl(bad), false);
  }
  let reply = Response.json({ ok: true });
  const calls = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, config.url);
    const payload = JSON.parse(JSON.parse(String(init.body)).payload);
    assert.deepEqual(payload, { action: "ping", timestamp: payload.timestamp });
    return reply;
  });
  await pingCourseChatFormScript(config);
  reply = new Response(null, { status: 302, headers: { location: "https://accounts.google.com/ServiceLogin" } });
  await assert.rejects(pingCourseChatFormScript(config), /접근 권한/u);
  assert.equal(calls.mock.callCount(), 2);
  reply = Response.json({ ok: false, code: "UNAUTHORIZED" });
  await assert.rejects(pingCourseChatFormScript(config), /연결 키/u);
});

test("생성 제목만 재정의하고 설문 문항은 강의명을 사용한다", async t => {
  const original = { questionFormUrl: "", responseSheetUrl: "", highlights: "", formIntroduction: null };
  const request = { draft: original, original, formTitle: "  오픈 특강 사전 설문  " };
  const change = chatRoomFormCreateSchema.parse(request);
  assert.equal(change.formTitle, "오픈 특강 사전 설문");
  for (const formTitle of ["  ", "가".repeat(201)]) {
    assert.equal(chatRoomFormCreateSchema.safeParse({ ...request, formTitle }).success, false);
  }
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const content = JSON.parse(JSON.parse(String(init.body)).payload);
    assert.equal(content.title, change.formTitle);
    assert.deepEqual(content.questions, getChatRoomFormQuestions(course.courseName));
    return Response.json(output);
  });
  await generateCourseChatForm(config, { ...course, formTitle: change.formTitle });
});

test("Google 제목이 비어 있을 때만 요청한 제목을 사용하고 기존 안내문과 실제 링크를 유지한다", async t => {
  const previousDescription = "Google에 저장된 기존 안내문";
  const requested = { ...course, formTitle: "새 강의 사전질문" };
  let reply: Record<string, unknown> = { ...output, formIntroduction: previousDescription };
  t.mock.method(globalThis, "fetch", async () => Response.json(reply));
  t.mock.method(console, "warn", () => {});
  const expected = { formTitle: requested.formTitle, formIntroduction: previousDescription,
    links: { respondentUrl: output.respondentUrl, responseSheetUrl: output.responseSheetUrl, shortRespondentUrl: output.shortRespondentUrl } };
  for (const formTitle of [undefined, null, "", "   "]) {
    reply.formTitle = formTitle;
    assert.deepEqual(await generateCourseChatForm(config, requested), expected);
  }
  assert.equal((await generateCourseChatForm(config, course)).formTitle, course.courseName + " 사전질문");
  reply.formTitle = "Google의 기존 제목";
  assert.deepEqual(await generateCourseChatForm(config, requested), { ...expected, formTitle: reply.formTitle });
  for (const fields of [{ formTitle: 123 }, { formIntroduction: undefined }, { respondentUrl: undefined }, { responseSheetUrl: undefined }]) {
    reply = { ...output, formTitle: null, ...fields };
    await assert.rejects(generateCourseChatForm(config, requested), /응답 형식/u);
  }
});

test("연결 확인은 Google 설정 오류별로 조치할 위치를 알려주고 원문을 노출하지 않는다", async t => {
  const cases = [
    { status: 200, body: "<html>Script function not found: doPost</html>", expected: /doPost.*공용 코드 복사/u },
    { status: 200, body: "<html>스크립트 함수(doPost)를 찾을 수 없습니다.</html>", expected: /doPost.*공용 코드 복사/u },
    { status: 200, body: "<html><title>Sign in - Google Accounts</title></html>", expected: /로그인 화면.*모든 사용자/u },
    { status: 200, body: "<html>Authorization is required to perform that action</html>", expected: /운영 계정.*승인/u },
    { status: 200, body: "<html>Google</html>", expected: /웹페이지.*새 버전/u },
    { status: 200, body: JSON.stringify({ version: 1 }), expected: /공용 코드의 응답/u },
    { status: 404, body: "", expected: /배포를 찾을 수 없/u },
    { status: 403, body: "", expected: /접근을 거부/u },
  ];
  let response: Response;
  t.mock.method(globalThis, "fetch", async () => response);
  for (const item of cases) {
    response = new Response(item.body, { status: item.status });
    await assert.rejects(pingCourseChatFormScript(config), error =>
      error instanceof Error && item.expected.test(error.message) && !error.message.includes("<html>"));
  }
});

test("생성 응답의 링크 역할을 확인하고 Google 단축 주소가 없으면 원본 주소를 보존한다", async t => {
  let data: Record<string, unknown> = { ...output };
  t.mock.method(globalThis, "fetch", async () => Response.json(data));
  for (const value of [undefined, null, "", "https://example.com/forms/abc", output.responseSheetUrl, "https://forms.gle@other.example/id"]) {
    data = { ...output, shortRespondentUrl: value };
    assert.deepEqual((await generateCourseChatForm(config, course)).links, {
      respondentUrl: output.respondentUrl, shortRespondentUrl: null, responseSheetUrl: output.responseSheetUrl,
    });
  }
  data = { ...output, shortRespondentUrl: "http://goo.gl/forms/surveyId" };
  assert.equal((await generateCourseChatForm(config, course)).links.shortRespondentUrl, "https://goo.gl/forms/surveyId");
  data = { ...output, shortRespondentUrl: "https://forms.gle/surveyId?usp=send_form#share" };
  assert.equal((await generateCourseChatForm(config, course)).links.shortRespondentUrl, "https://forms.gle/surveyId");
  for (const values of [{ respondentUrl: "https://docs.google.com/forms/d/site/edit" }, { respondentUrl: output.responseSheetUrl },
    { respondentUrl: "https://other.example/forms/d/site/viewform" }, { responseSheetUrl: output.respondentUrl },
    { respondentUrl: output.respondentUrl + "?edit2=private-response" }]) {
    data = { ...output, ...values };
    await assert.rejects(generateCourseChatForm(config, course), /응답 형식/u);
  }
});

test("Workspace URL에서도 참가자·운영자 구분을 유지하며 특정 로그인 계정 번호를 제거한다", async t => {
  const info = t.mock.method(console, "warn", () => {});
  let reply = { ...output, respondentUrl: "https://docs.google.com/a/workspace.example/forms/u/4/d/e/demo-id/viewform?authuser=4&usp=sharing",
    responseSheetUrl: "https://docs.google.com/a/workspace.example/spreadsheets/u/4/d/demo-id/edit?gid=12#gid=12" };
  t.mock.method(globalThis, "fetch", async () => Response.json(reply));
  assert.deepEqual((await generateCourseChatForm(config, course)).links, { respondentUrl: output.respondentUrl + "?usp=sharing",
    responseSheetUrl: output.responseSheetUrl + "?gid=12#gid=12", shortRespondentUrl: output.shortRespondentUrl });
  reply = { ...reply, responseSheetUrl: "https://drive.google.com/open?id=secret-spreadsheet-id" };
  await assert.rejects(generateCourseChatForm(config, course), /운영자용 응답 시트 주소/u);
  assert.equal(info.mock.callCount(), 1);
  assert.ok(!JSON.stringify(info.mock.calls[0].arguments).includes("secret-spreadsheet-id"));
  for (const shape of ["ccc", "viewform"]) {
    reply = { ...reply, responseSheetUrl: "https://docs.google.com/a/private-tenant.example/spreadsheet/" + shape + "?key=private-id" };
    await assert.rejects(generateCourseChatForm(config, course), /운영자용 응답 시트 주소/u);
    assert.deepEqual(info.mock.calls.at(-1)?.arguments, ["Google 설문 생성 응답 검증 실패",
      [{ field: "responseSheetUrl", reason: "invalid_format", shape: "/a/*/spreadsheet/" + shape }]]);
  }
});
