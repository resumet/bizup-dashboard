import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("강의별 두 출석부의 공개 범위, 접근 권한, 시도 제한 및 최초 출석 보존", async () => {
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create table courses(id uuid primary key, name text); grant select on courses to service_role;");
    const file = (await readdir("supabase/migrations")).find(f => f.endsWith("_course_attendance.sql"));
    assert.ok(file);
    await db.exec(await readFile("supabase/migrations/" + file, "utf8"));
    await db.exec("insert into courses values (gen_random_uuid(), '강의'); set role service_role");
    const insert = "insert into course_attendance_books(course_id, round, code) select id,$1,$2 from courses returning id";
    const first = (await db.query<{ id: string }>(insert, [1, "000001"])).rows[0].id;
    await assert.rejects(db.query(insert, [2, "000001"]), /unique/);
    const second = (await db.query<{ id: string }>(insert, [2, "000002"])).rows[0].id;
    await assert.rejects(db.query(insert, [3, "000003"]), /check constraint/);
    const sql = "select record_course_attendance($1,$2,$3,'이름','01012345678','a@example.org') as status";
    const record = async (book: string, code: string, id = "123") =>
      (await db.query<{ status: string }>(sql, [book, code, id])).rows[0].status;
    assert.equal(await record(first, "000001"), "closed");
    await db.exec("update course_attendance_books set published = true");
    for (let n = 0; n < 5; n++) assert.equal(await record(first, "000002"), "invalid");
    assert.equal(await record(first, "000001"), "limited");
    assert.equal(await record(second, "000002"), "recorded");
    await db.exec("update course_attendance_attempts set started_at = now() - interval '6 minutes'");
    assert.equal(await record(first, "000001"), "recorded");
    const read = "select name,phone,email,course_name,attended_at from course_attendance_entries";
    const rows = (await db.query<{ course_name: string }>(read)).rows;
    assert.equal(rows.length, 2);
    assert.equal(rows[0].course_name, "강의");
    assert.equal(await record(first, "000001"), "duplicate");
    assert.deepEqual((await db.query(read)).rows, rows);
    await db.exec("update course_attendance_books set published = false");
    assert.equal(await record(first, "000001", "456"), "closed");
    for (const role of ["anon", "authenticated"]) {
      await db.exec("reset role; set role " + role);
      await assert.rejects(db.query(read), /permission denied/);
      await assert.rejects(db.query("select code from course_attendance_books"), /permission denied/);
      await assert.rejects(record(first, "000001"), /permission denied/);
    }
    await db.exec("reset role");
    await db.exec(await readFile("supabase/migrations/20261221010000_attendance_form.sql", "utf8"));
    await db.exec("set role service_role");
    const submit = async (phone: string, name = "테스트", consent = true) =>
      (await db.query<{ status: string }>("select check_in_course($1,$2,$3,$4)->>'result' as status",
        [first, name, phone, consent])).rows[0].status;
    assert.equal(await submit("010-0000-1234"), "closed");
    await db.exec("update course_attendance_books set published = true");
    assert.equal(await submit("011-0000-1234"), "invalid");
    assert.equal(await submit("010-0000-1234", " "), "invalid");
    assert.equal(await submit("010-0000-1234", "테스트", false), "invalid");
    assert.equal(await submit("010-1234-5678"), "recorded");
    assert.equal((await db.query(read)).rows.length, 2);
    assert.equal(await submit("010-0000-1234"), "recorded");
    const saved = (await db.query(read)).rows;
    assert.equal(saved.length, 3);
    assert.equal(await submit("010-0000-1234", "재시도"), "recorded");
    assert.deepEqual((await db.query(read)).rows, saved);
    await db.exec("reset role; set role anon");
    await assert.rejects(submit("010-0000-1234"), /permission denied/);
  } finally { await db.close(); }
});
