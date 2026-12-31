import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("무료 신청자 동의 이관과 신규 등록, 기존 증빙·차단·철회 보존", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users(id uuid primary key);
      create table courses(id uuid primary key,free_webinar_at timestamptz);
      create table course_free_students(course_id uuid,rows jsonb,search_revision uuid);
      insert into courses values(gen_random_uuid(),now());
      insert into course_free_students select id,'[
        {"email":" Old@example.org ","appliedAt":"2025-01-01 12:00"},
        {"email":"manual@example.org","appliedAt":"2025-01-01T10:00:00Z"},
        {"email":"blocked@example.org","appliedAt":"2025-01-01T10:00:00Z"},
        {"email":"bad","appliedAt":"2025-01-01 12:00"},
        {"email":"bad@example.org","appliedAt":"invalid"}]'::jsonb,gen_random_uuid() from courses;`);
    const apply = async (file:string) => db.exec(await readFile("supabase/migrations/"+file+".sql","utf8"));
    await apply("20261223093000_email_nurturing");
    await db.exec(`insert into email_suppressions(email,reason) values('blocked@example.org','unsubscribe');
      insert into email_consents(course_id,email,granted_at,source,version,recorded_by)
      select id,'manual@example.org',now(),'manual','v1',gen_random_uuid() from courses;`);
    await apply("20261231175758_free_applicant_email_consent");
    const addresses = async () => (await db.query<{email:string}>("select email from email_consents order by email")).rows.map(r=>r.email);
    assert.deepEqual(await addresses(),["manual@example.org","old@example.org"]);
    assert.equal((await db.query("select 1 from email_consents where granted_at='2025-01-01T03:00Z' and recorded_by is null")).rows.length,1);
    await db.exec(`delete from email_consents where email='old@example.org';
      update course_free_students set rows=rows||'[{"email":"new@example.org","appliedAt":"2025-01-02T01:00:00Z"}]'::jsonb;
      update course_free_students set rows=rows;
      insert into courses values(gen_random_uuid(),now());
      insert into course_free_students select id,'[{"email":"insert@example.org","appliedAt":"2025-01-03T01:00:00Z"}]',gen_random_uuid()
      from courses where id not in (select course_id from course_free_students);`);
    assert.deepEqual(await addresses(),["insert@example.org","manual@example.org","new@example.org"]);
    assert.equal((await db.query("select 1 from email_jobs")).rows.length,0);
  } finally {
    await db.close();
  }
});
