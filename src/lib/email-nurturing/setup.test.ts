import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { setupBatch } from "./setup";
import { dueAt, stages, welcome, validSchedule } from "./model";

const entry = (step: string) => ({
  step,
  version: null,
  content: { subject: step, preview: "", body: "안녕하세요" },
});
test("자동 발송 단계와 서울 기준 당일 시각을 검증한다", () => {
  assert.deepEqual(stages, ["welcome", "welcome_nurture", "15", "7", "5", "3", "1", "0", "0-pm"]);
  const { drafts } = setupBatch.parse({ drafts: [entry("0"), entry("0-pm")] });
  assert.deepEqual(
    drafts.map(({ schedule: s }) =>
      dueAt("2027-01-07T10:30:00Z", s.days, s.time),
    ),
    ["2027-01-07T01:00:00.000Z", "2027-01-07T10:00:00.000Z"],
  );
  for (const drafts of [
    [entry("10")],
    [entry("12")],
    [entry("0"), entry("0")],
    [{ ...entry("0-pm"), time: "10:00" }],
    [{ ...entry("1"), enabled: true }],
    [{ ...entry("welcome"), time: "12:00" }],
    [{ ...entry("welcome"), days: 1 }],
    [{ ...entry("welcome"), receiptConfirmed: true }],
    [{ ...entry("welcome"), content: { ...welcome, receiptApproved: true } }],
    [{ ...entry("welcome_nurture"), time: "10:00" }],
    [{ ...entry("welcome_nurture"), days: 1 }],
    [{ ...entry("welcome_nurture"), delayMinutes: 1 }],
    [{ ...entry("welcome_nurture"), enabled: true }],
  ]) {
    assert.equal(setupBatch.safeParse({ drafts }).success, false);
  }
  assert.equal(setupBatch.safeParse({ drafts: [{ ...entry("welcome"), content: welcome }] }).success, true);
  for (const field of ["subject", "preview", "body"]) {
    for (const value of ["쿠폰 할인", "(광고) 특가", "https://example.org/", "![사진]({{application_link}})"]) {
      const content = { ...welcome, [field]: value };
      assert.equal(setupBatch.safeParse({ drafts: [{ ...entry("welcome"), content }] }).success, false);
    }
  }
  const { schedule } = setupBatch.parse({ drafts: [entry("welcome_nurture")] }).drafts[0];
  assert.equal(schedule.delayMinutes, 10);
  for (const delayMinutes of [0, 10, 1440]) assert.ok(validSchedule({ ...schedule, delayMinutes }));
  for (const delayMinutes of [-1, 1.1, 1441, undefined]) assert.ok(!validSchedule({ ...schedule, delayMinutes }));
});

test("키 범위, 버전 충돌 시 일괄 롤백, 발송 설정 보존과 폐기 확인", async () => {
  const db = new PGlite();
  const course = crypto.randomUUID(),
    actor = crypto.randomUUID(),
    hash = "a".repeat(64);
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users(id uuid primary key);
      insert into auth.users values('${actor}');
      create table courses(id uuid primary key,name text,instructor_name text,free_webinar_at timestamptz);
      create table course_free_students(course_id uuid,rows jsonb,search_revision uuid);
      insert into courses(id) values('${course}');`);
    await db.exec(
      await readFile(
        "supabase/migrations/20261223093000_email_nurturing.sql",
        "utf8",
      ),
    );
    await db.exec(`insert into email_templates(course_id,content,draft_schedule)
      values('${course}','{}','{"step":"12","days":12,"time":"10:00:00"}');
      insert into email_campaigns(course_id,template_id,content,step,approved_by)
      select course_id,id,content,'12','${actor}' from email_templates;`);
    await db.exec(
      await readFile(
        "supabase/migrations/20261224030000_email_setup_api.sql",
        "utf8",
      ),
    );
    assert.deepEqual(
      (await db.query("select enabled from email_campaigns")).rows,
      [{ enabled: false }],
    );
    await db.query(
      "insert into email_setup_keys values($1,$2,$3,now()+interval '1 day')",
      [course, hash, actor],
    );
    const save = (steps: string[], id = course) =>
      db.query("select save_email_setup($1,$2,$3)", [
        hash,
        id,
        JSON.stringify(setupBatch.parse({ drafts: steps.map(entry) }).drafts),
      ]);
    await assert.rejects(save(["0"], crypto.randomUUID()), /invalid key/);
    await save(["0", "0-pm"]);
    await assert.rejects(save(["1", "0"]), /draft conflict/);
    assert.deepEqual(
      (
        await db.query(
          "select draft_schedule->>'step' as step from email_templates where draft_schedule is not null order by step",
        )
      ).rows,
      [{ step: "0" }, { step: "0-pm" }],
    );
    await save(["welcome", "welcome_nurture"]);
    await assert.rejects(save(["3", "welcome"]), /draft conflict/);
    await assert.rejects(save(["3", "welcome_nurture"]), /draft conflict/);
    assert.equal((await db.query("select id from email_templates where draft_schedule->>'step'='3'")).rows.length, 0);
    assert.equal((await db.query("select id from email_campaigns where enabled")).rows.length, 0);
    await db.exec("delete from email_setup_keys");
    await assert.rejects(save(["1"]), /invalid key/);
  } finally {
    await db.close();
  }
});
