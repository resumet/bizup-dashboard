import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { parseMeaningTrackingApplyList } from "@/lib/admin/meaning-tracking";

test("무료신청 명단의 광고 랜딩 수는 ApplyList 규칙을 따르고 분류 불가와 0을 구분한다", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create table course_free_students(id int primary key, rows jsonb not null);
    grant select on course_free_students to service_role;`);
  await db.exec(await readFile("supabase/migrations/20261210150315_sales_report_paid_landing_applicants.sql", "utf8"));

  const tagged = [
    { inflowPath: "그로스 임팩트", mediaChannel: "구 글" },
    { inflowPath: "그로스임팩트", mediaChannel: "\t메타 " },
    { inflowPath: "그로스임팩트", mediaChannel: "메타광고" },
    { inflowPath: "유튜브", mediaChannel: "구글" },
  ];
  const imported = parseMeaningTrackingApplyList([
    ["신청일", "유입경로", "진행매체"],
    ...tagged.map(tag => ["2026-12-01", tag.inflowPath, tag.mediaChannel]),
  ], "2026-12-02");
  const expected = imported.dailyByDate["12-01"];
  const rosters = [tagged, [tagged[2], tagged[3]], [], [{ inflowPath: null }, { mediaChannel: "\t" }], [{ inflowPath: "그로스임팩트" }]];
  for (const [id, roster] of rosters.entries()) {
    await db.query("insert into course_free_students values ($1, $2)", [id, JSON.stringify(roster)]);
  }
  await db.exec("set role service_role");
  const { rows } = await db.query<{ count: number | null }>("select s.paid_landing_applicant_count as count from course_free_students s order by id");
  assert.deepEqual(rows.map(row => row.count), [expected.googleLandingDb + expected.metaLandingDb, 0, 0, null, null]);
  assert.equal(rows[0].count, 2);
  const privileges = await db.query(`select
    has_function_privilege('anon', oid, 'execute') as anon,
    has_function_privilege('authenticated', oid, 'execute') as member,
    prosecdef as definer from pg_proc where proname='paid_landing_applicant_count'`);
  assert.deepEqual(privileges.rows, [{ anon: false, member: false, definer: false }]);
});
