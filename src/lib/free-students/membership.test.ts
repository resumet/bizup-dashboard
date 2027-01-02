import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { countMembership, existingRate, rosterMembership, totalMembership } from "./membership";

test("명단의 신규회원 표기를 정규화하고 미확인을 분리한다", () => {
  const rows = [false, "아니오", " NO ", true, "1", "예", null, "기타"].map(isNewUser => ({ isNewUser }));
  const counts = rosterMembership(rows);
  assert.deepEqual(counts, { total: 8, existing: 3, joined: 3, unknown: 2 });
  assert.equal(existingRate(counts), "37.5%");
  assert.equal(existingRate(rosterMembership([])), "—");
  assert.equal(existingRate(countMembership({ "": 3 })), "—");
  assert.equal(existingRate(countMembership({ true: 2 })), "0.0%");
});

test("전체 비율은 강의별 비율 평균 대신 모든 신청 건수로 계산한다", () => {
  const aggregate = totalMembership([countMembership({ false: 1 }), countMembership({ true: 999 })]);
  assert.equal(existingRate(aggregate), "0.1%");
  assert.equal(existingRate(countMembership({ false: 9554, true: 34446 })), "21.7%");
});

test("집계 함수는 허용된 강의의 가입 구분 건수만 반환하고 명단과 일치한다", async () => {
  const db = new PGlite();
  const workspace = "00000000-0000-4000-8000-000000000001";
  const ids = [2, 3, 4, 5].map(n => workspace.slice(0, -1) + n);
  const query = "select * from public.free_applicant_membership_counts($1,$2)";
  const params = [workspace, ids.slice(0, 3)];
  const rows = [true, false, "false", "기존", null].map(isNewUser => ({ isNewUser, username: "테스트" }));
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table public.courses(id uuid primary key, workspace_id uuid);
      create table public.course_free_students(course_id uuid primary key, rows jsonb);
      grant select on public.courses, public.course_free_students to service_role;`);
    for (const id of ids) {
      await db.query("insert into courses values ($1,$2)", [id, id === ids[1] ? ids[1] : workspace]);
      await db.query("insert into course_free_students values ($1,$2)", [id, JSON.stringify(id === ids[2] ? [] : rows)]);
    }
    await db.exec(await readFile("supabase/migrations/20270102023831_free_applicant_membership_counts.sql", "utf8"));
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`reset role; set role ${role}`);
      await assert.rejects(db.query(query, params), /permission denied for function/);
    }
    await db.exec("reset role; set role service_role");
    const result = await db.query<{ course_id: string; flags: Record<string, number> }>(query, params);
    assert.deepEqual(result.rows, [{ course_id: ids[0], flags: { true: 1, false: 2, 기존: 1, "": 1 } }]);
    assert.deepEqual(countMembership(result.rows[0].flags), rosterMembership(rows));
    await db.exec("reset role; drop function public.free_applicant_membership_counts(uuid, uuid[])");
    assert.equal((await db.query("select * from course_free_students")).rows.length, 4);
  } finally {
    await db.close();
  }
});
