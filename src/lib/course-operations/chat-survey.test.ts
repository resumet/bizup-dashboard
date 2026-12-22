import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { submissionSchema, surveyDraft } from "./chat-survey";

const answers = { name: "홍길동", job: "직장인", ages: ["30대"], sideJob: "없음", question: "어떻게 시작하나요?", consent: true };

test("이름을 포함한 필수 응답, 동의 및 연령대 값을 검증한다", () => {
  const valid = (changes: object) => submissionSchema.safeParse({ submissionId: randomUUID(), answers: { ...answers, ...changes } }).success;
  assert.equal(valid({}), true);
  assert.equal(valid({ ages: ["20대", "30대"] }), false);
  for (const [key, limit] of Object.entries({ name: 50, job: 50, sideJob: 50, question: 500 })) {
    assert.equal(valid({ [key]: "가".repeat(limit) }), true);
    assert.equal(valid({ [key]: "가".repeat(limit + 1) }), false);
  }
  for (const change of [{ name: undefined }, { name: "" }, { name: "   " }, { job: " " }, { question: "" }, { ages: [] }, { ages: ["기타"] }, { ages: ["20대","20대"] },
    { consent: false }, { sideJob: "" }, { question: "가".repeat(3001) }, { phone: "개인정보" }]) assert.equal(valid(change), false);
});

test("강의별 설문 전환, 동시 수정, 접수 마감, 재제출 및 응답 권한을 검증한다", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table courses(id uuid primary key, workspace_id uuid, name text, pre_question_form_link text,
        pre_question_responses_link text, updated_at timestamptz);`);
    for (const name of ["20261212110925_course_chat_room_highlights","20261212125601_course_pre_question_form_introduction",
      "20261212164224_course_chat_room_notice_override","20261222065350_course_chat_surveys",
      "20261222071147_course_chat_survey_short_links"]) {
      await db.exec(await readFile("supabase/migrations/" + name + ".sql", "utf8"));
    }
    const course = randomUUID(), workspace = randomUUID(), token = randomUUID(), submission = randomUUID();
    const original = { questionFormUrl: "https://forms.gle/old", responseSheetUrl: "https://docs.google.com/spreadsheets/d/old",
      highlights: "", noticeOverride: "설문 https://forms.gle/old", formIntroduction: null };
    await db.query("insert into courses(id,workspace_id,pre_question_form_link,pre_question_responses_link,chat_room_notice_override) values ($1,$2,$3,$4,$5)",
      [course,workspace,original.questionFormUrl,original.responseSheetUrl,original.noticeOverride]);
    const draft = surveyDraft(original, "https://example.test", course, token);
    assert.equal(draft.noticeOverride, "설문 " + draft.questionFormUrl);
    assert.ok(!draft.noticeOverride.includes(draft.responseSheetUrl));
    const save = async (revision: number, active: boolean, member = workspace) =>
      (await db.query<{ ok: boolean }>("select save_course_chat_survey($1,$2,$3,$4,$5,'설문',$6,$7) ok",
        [course,member,JSON.stringify(revision ? draft : original),JSON.stringify(draft),token,active,revision])).rows[0].ok;
    const submit = async (id = token) => (await db.query<{ ok: boolean }>(
      "select submit_course_chat_answer($1,$2,$3) ok",[id,submission,JSON.stringify(answers)])).rows[0].ok;
    assert.equal(await save(0,true,randomUUID()),false);
    assert.equal(await save(0,true),true);
    await db.exec("update course_chat_surveys set form_short_url='https://bizup.im/form123',answers_short_url='https://bizup.im/ans1234'");
    await assert.rejects(db.exec("update course_chat_surveys set answers_short_url=form_short_url"), /check constraint/);
    await assert.rejects(db.exec("update course_chat_surveys set form_short_url='https://example.com/form123'"), /check constraint/);
    assert.equal(await submit(randomUUID()),false);
    assert.equal(await submit(),true);
    assert.equal(await submit(),true);
    assert.equal((await db.query("select * from course_chat_answers")).rows.length,1);
    assert.equal(await save(1,false),true);
    assert.equal(await save(1,true),false);
    assert.equal(await submit(),false);
    assert.equal(await save(2,true),true);
    assert.deepEqual((await db.query("select form_short_url,answers_short_url from course_chat_surveys")).rows,
      [{ form_short_url: "https://bizup.im/form123", answers_short_url: "https://bizup.im/ans1234" }]);
    assert.equal((await db.query<{ previous_sheet: string }>("select previous_sheet from course_chat_surveys")).rows[0].previous_sheet,original.responseSheetUrl);
    await db.exec("update courses set pre_question_form_link=''");
    assert.equal(await submit(),false);
    for (const role of ["anon","authenticated"]) {
      await db.exec("set role " + role);
      await assert.rejects(db.query("select * from course_chat_answers"),/permission denied/);
      await assert.rejects(submit(),/permission denied/);
      await db.exec("reset role");
    }
  } finally { await db.close(); }
});
