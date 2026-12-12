import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { chatRoomFormCreateSchema, chatRoomInfoChangeSchema, chatRoomInfoFromCourse, getChatRoomInfoError, getQuestionFormUrlError,
  MAX_CHAT_ROOM_NOTICE_LENGTH, sameChatRoomDraft } from "./chat-room-info";

const legacyEmpty = { questionFormUrl: "", responseSheetUrl: "", highlights: "" };
const empty = { ...legacyEmpty, formIntroduction: null };
const sample = {
  questionFormUrl: "https://docs.google.com/forms/d/e/example/viewform?usp=sf_link",
  responseSheetUrl: "https://docs.google.com/spreadsheets/d/example/edit",
  highlights: "첫 고객 찾기\n두 번째 계약 연결하기",
  formIntroduction: "환영합니다.\n\n미리 질문을 남겨 주세요. ",
};

test("참여자에게 제공할 폼 링크와 운영용 응답 시트 주소를 구분한다", () => {
  for (const url of ["https://forms.gle/Example", "https://bizup.im/short", sample.questionFormUrl, ""]) {
    assert.equal(getQuestionFormUrlError(url), null);
  }
  for (const url of [sample.responseSheetUrl, "https://docs.google.com/forms/d/example/edit#responses",
    sample.questionFormUrl + "&edit2=secret", "javascript:alert(1)", "https://a:b@example.com/", "x".repeat(2001)]) {
    assert.ok(getQuestionFormUrlError(url), url);
  }
  assert.equal(getChatRoomInfoError(sample), null);
  assert.ok(getQuestionFormUrlError("https://bizup.im/short#view", "https://bizup.im/short"));
  assert.ok(getChatRoomInfoError({ ...sample, responseSheetUrl: sample.questionFormUrl }));
  assert.ok(getChatRoomInfoError({ ...sample, questionFormUrl: "https://bizup.im/short", responseSheetUrl: "https://bizup.im/short" }));
  assert.ok(getChatRoomInfoError({ ...sample, highlights: "가".repeat(4001) }));
  const course = { pre_question_form_link: null, pre_question_responses_link: null, chat_room_highlights: "",
    pre_question_form_introduction: null, chat_room_notice_override: null };
  assert.deepEqual(chatRoomInfoFromCourse(course), { ...empty, noticeOverride: null });
  for (const formIntroduction of [sample.formIntroduction, "", null]) {
    assert.equal(chatRoomInfoFromCourse({ ...course, pre_question_form_introduction: formIntroduction }).formIntroduction, formIntroduction);
  }
  assert.ok(getChatRoomInfoError({ ...sample, formIntroduction: "가".repeat(4001) }));
  assert.equal(chatRoomInfoChangeSchema.safeParse({ draft: sample, original: empty }).success, true);
  assert.equal(chatRoomInfoChangeSchema.safeParse({ draft: legacyEmpty, original: legacyEmpty }).success, true);
  assert.equal(chatRoomInfoChangeSchema.safeParse({ draft: sample, original: legacyEmpty }).success, false);
  assert.equal(chatRoomInfoChangeSchema.safeParse({ draft: legacyEmpty, original: empty }).success, false);
  assert.equal(chatRoomInfoChangeSchema.safeParse({ draft: { ...sample, name: "추가 필드" }, original: empty }).success, false);
});

test("단톡방 안내문 수정본과 자동 안내문 복원을 구분하고 이전 화면의 요청 형식을 유지한다", () => {
  const notice = "  오늘 저녁 웨비나 안내\n\n질문을 남겨 주세요.  ";
  const original = { ...empty, noticeOverride: null };
  const draft = { ...empty, noticeOverride: notice };
  for (const schema of [chatRoomInfoChangeSchema, chatRoomFormCreateSchema]) {
    assert.equal(schema.parse({ original, draft }).draft.noticeOverride, notice);
    assert.equal(schema.parse({ original: draft, draft: original }).draft.noticeOverride, null);
    assert.ok(schema.safeParse({ original: empty, draft: empty }).success);
    assert.equal(schema.safeParse({ original: empty, draft }).success, false);
    assert.equal(schema.safeParse({ original, draft: empty }).success, false);
  }
  const course = { pre_question_form_link: null, pre_question_responses_link: null, chat_room_highlights: "",
    pre_question_form_introduction: null, chat_room_notice_override: notice };
  assert.deepEqual(chatRoomInfoFromCourse(course), draft);
  assert.deepEqual(chatRoomInfoFromCourse(course, false), empty);
  assert.equal(sameChatRoomDraft(draft, original), false);
  assert.equal(sameChatRoomDraft(draft, chatRoomInfoFromCourse(course)), true);
  assert.equal(getChatRoomInfoError({ ...empty, noticeOverride: "가".repeat(MAX_CHAT_ROOM_NOTICE_LENGTH) }), null);
  for (const invalid of ["", "\n    ", "가".repeat(MAX_CHAT_ROOM_NOTICE_LENGTH + 1)]) {
    assert.match(getChatRoomInfoError({ ...empty, noticeOverride: invalid }) ?? "", /단톡방 안내문/);
  }
});

test("단톡방 정보 저장은 강의와 워크스페이스를 확인하고 같은 필드의 동시 수정을 보호한다", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table courses(id uuid primary key, workspace_id uuid, name text, pre_question_form_link text,
        pre_question_responses_link text, updated_at timestamptz);`);
    await db.exec(await readFile("supabase/migrations/20261212110925_course_chat_room_highlights.sql", "utf8"));
    const introMigration = (await readdir("supabase/migrations")).find(name => name.endsWith("_course_pre_question_form_introduction.sql"));
    assert.ok(introMigration);
    await db.exec(await readFile(`supabase/migrations/${introMigration}`, "utf8"));
    const courseId = randomUUID(), workspaceId = randomUUID();
    await db.query("insert into courses (id,workspace_id,name,pre_question_responses_link) values ($1,$2,'강의명','')", [courseId,workspaceId]);
    await db.exec(await readFile("supabase/migrations/20261212164224_course_chat_room_notice_override.sql", "utf8"));
    type RequestDraft = typeof legacyEmpty & { formIntroduction?: string | null; noticeOverride?: string | null };
    const save = async (original: RequestDraft, draft: RequestDraft, workspace = workspaceId) =>
      (await db.query<{ saved: boolean }>("select save_course_chat_room_info($1,$2,$3,$4) as saved",
        [courseId,workspace,JSON.stringify(original),JSON.stringify(draft)])).rows[0].saved;
    assert.equal(await save(empty,sample,randomUUID()), false);
    assert.equal(await save(empty,sample), true);
    const legacySample = { questionFormUrl: sample.questionFormUrl, responseSheetUrl: sample.responseSheetUrl, highlights: sample.highlights };
    const readIntro = async () => (await db.query<{ value: string | null }>("select pre_question_form_introduction as value from courses where id = $1", [courseId])).rows[0].value;
    assert.equal(await save(legacySample, legacySample), true);
    assert.equal(await readIntro(), sample.formIntroduction);
    assert.equal(await save(legacySample, { ...legacySample, formIntroduction: "" }), false);
    const blankIntro = { ...sample, formIntroduction: "" };
    assert.equal(await save(sample, blankIntro), true);
    assert.equal(await readIntro(), "");
    assert.equal(await save(sample, { ...sample, formIntroduction: "오래된 수정" }), false);
    assert.equal(await save({ ...blankIntro, formIntroduction: null }, sample), false);
    assert.equal(await save(blankIntro, sample), true);
    await assert.rejects(save(sample, { ...sample, formIntroduction: "가".repeat(4001) }), /check constraint/);
    const readNotice = async () => (await db.query<{ value: string | null }>(
      "select chat_room_notice_override as value from courses where id = $1", [courseId])).rows[0].value;
    const auto = { ...sample, noticeOverride: null };
    const edited = { ...sample, noticeOverride: "  안녕하세요!\n\n수정한 공지입니다.  " };
    assert.equal(await readNotice(), null);
    assert.equal(await save(auto, edited), true);
    assert.equal(await save(auto, { ...auto, noticeOverride: "다른 편집자의 이전 문안" }), false);
    assert.equal(await save(sample, edited), false);
    assert.equal(await save(edited, sample), false);
    assert.equal(await save(legacySample, legacySample), true);
    assert.equal(await save(sample, sample), true);
    assert.equal(await readNotice(), edited.noticeOverride);
    for (const invalid of ["", " \n\t ", "가".repeat(20_001)]) {
      await assert.rejects(save(edited, { ...edited, noticeOverride: invalid }), /check constraint/);
    }
    assert.equal(await save(edited, auto), true);
    assert.equal(await readNotice(), null);
    assert.equal(await save(empty,{ ...sample, highlights: "다른 담당자 변경" }), false);
    await db.query("update courses set pre_question_responses_link = '다른 화면에서 수정' where id = $1", [courseId]);
    assert.equal(await save(sample,{ ...sample, highlights: "이전 값" }), false);
    assert.deepEqual((await db.query("select name, chat_room_highlights, pre_question_responses_link from courses")).rows, [
      { name: "강의명", chat_room_highlights: sample.highlights, pre_question_responses_link: "다른 화면에서 수정" },
    ]);
    await db.exec("set role authenticated");
    await assert.rejects(save(empty,sample), /permission denied/);
  } finally {
    await db.close();
  }
});
