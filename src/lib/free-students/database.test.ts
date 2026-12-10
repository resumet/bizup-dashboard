import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("강의별 명단은 원자적으로 저장하고 중복·잘못된 형식·직접 접근을 차단한다", async () => {
  const db = new PGlite();
  const courseId = "00000000-0000-4000-8000-000000000001";
  try {
    await db.exec(`create role authenticated; create role anon; create role service_role;
      create schema auth; create table auth.users(id uuid primary key);
      create table public.courses(id uuid primary key);
      insert into public.courses values ('${courseId}');`);
    await db.exec(await readFile("supabase/migrations/20261115174241_add_course_free_students.sql", "utf8"));
    await db.exec(await readFile("supabase/migrations/20261115175453_add_free_student_applicant_count.sql", "utf8"));
    await db.exec("set role service_role");
    await db.query("insert into public.course_free_students(course_id,source_url,rows) values ($1,$2,$3)", [courseId, "https://example.test", JSON.stringify([{ username: "테스트", isNewUser: false }])]);
    await db.exec("reset role");
    await db.exec(await readFile("supabase/migrations/20261210043422_field_mcn_roster_sharing.sql", "utf8"));
    await db.exec("set role service_role");
    assert.deepEqual((await db.query("select field_mcn_share_enabled,field_mcn_share_masked from public.course_free_students")).rows,
      [{ field_mcn_share_enabled: false, field_mcn_share_masked: true }]);
    await assert.rejects(db.query("insert into public.course_free_students(course_id,source_url) values ($1,'x')", [courseId]), /duplicate/);
    await assert.rejects(db.query("update public.course_free_students set rows='{}' where course_id=$1", [courseId]), /check constraint|non-array/);
    const before = await db.query<{ rows: unknown; updated_at: string }>("select rows,updated_at from public.course_free_students where course_id=$1", [courseId]);
    assert.deepEqual(before.rows[0].rows, [{ username: "테스트", isNewUser: false }]);
    assert.equal((await db.query<{ applicant_count: number }>("select applicant_count from public.course_free_students")).rows[0].applicant_count, 1);
    const stale = await db.query("update public.course_free_students set rows='[]' where course_id=$1 and updated_at='2000-01-01' returning course_id", [courseId]);
    assert.equal(stale.rows.length, 0);
    await db.query("update public.course_free_students set rows='[]' where course_id=$1", [courseId]);
    assert.equal((await db.query<{ applicant_count: number }>("select applicant_count from public.course_free_students")).rows[0].applicant_count, 0);
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`reset role; set role ${role}`);
      await assert.rejects(db.query("select * from public.course_free_students"), /permission denied/);
    }
    await db.exec(`reset role; delete from public.courses where id='${courseId}'`);
    assert.equal((await db.query("select * from public.course_free_students")).rows.length, 0);
  } finally { await db.close(); }
});

test("필수 연락처는 워크스페이스별로 번호가 유일하고 직접 조회할 수 없다", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create table public.workspaces(id uuid primary key);
      insert into public.workspaces values ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002');`);
    await db.exec(await readFile("supabase/migrations/20261204023227_required_phone_sales_contacts.sql", "utf8"));
    await db.exec("set role service_role");
    const insert = (workspace: number, phone: string) => db.query("insert into public.required_phone_sales_contacts values ($1,$2,'테스트')",
      [`00000000-0000-4000-8000-00000000000${workspace}`, phone]);
    await insert(1, "01000000001");
    await assert.rejects(insert(1, "01000000001"), /duplicate/);
    await assert.rejects(insert(1, "+821000000001"), /check constraint/);
    await insert(2, "01000000001");
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`reset role; set role ${role}`);
      await assert.rejects(db.query("select * from public.required_phone_sales_contacts"), /permission denied/);
    }
  } finally { await db.close(); }
});
