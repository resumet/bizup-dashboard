import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("초기 안전 정책 마이그레이션의 전체 중지, Gmail 전달 이력과 미확인 반송", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table email_jobs(id int primary key,email text,status text constraint email_jobs_status_check check(true),
        sent_at timestamptz,lease uuid,leased_until timestamptz,error text);
      create table email_settings(paused boolean);
      create table email_domain_policy(singleton boolean,domains text[]);
      insert into email_domain_policy values(true,'{}');
      create table email_events(job_id int,kind text);
      create table email_suppressions(email text,reason text);
      create table email_bounce_details(job_id int,bounce_type text);
      create table email_test_runs(email text,delivered_at timestamptz,failure text);`);
    await db.exec(await readFile("supabase/migrations/20270102085315_email_safety.sql","utf8"));
    const check = async (email: string) => (await db.query<{v:string}>(
      "select email_safety_check($1) v",[email])).rows[0].v;
    assert.equal(await check("x@example.org"),"stopped");
    await db.exec("insert into email_jobs values (0,'x@example.org','queued')");
    assert.deepEqual((await db.query("select status from email_jobs")).rows,[{status:"held"}]);
    await db.exec("update email_safety set stopped=false");
    for (const d of ["kakao.com","daum.net","hanmail.net","nate.com"])
      assert.equal(await check("x@"+d),"excluded");
    assert.equal(await check("a@gmail.com"),"held");
    await db.exec(`insert into email_jobs select i,i||'@example.org','accepted',now() from generate_series(1,500) i;
      update email_jobs set email='a@gmail.com',status='delivered' where id=500;
      update email_jobs set status='bounced' where id<=9;`);
    assert.equal(await check("A@GMAIL.COM"),"allow");
    assert.equal(await check("1@example.org"),"held");
    await db.exec("insert into email_suppressions select email,'bounced' from email_jobs where id between 1 and 8");
    assert.equal(await check("1@example.org"),"excluded");
    assert.equal(await check("a@gmail.com"),"allow");
    await db.exec("insert into email_bounce_details values(9,'Permanent'); update email_jobs set sent_at=now()-interval '2 days'");
    assert.equal(await check("a@gmail.com"),"stopped");
    await db.exec("update email_jobs set status='queued' where id=500");
    assert.deepEqual((await db.query("select status from email_jobs where id=500")).rows,[{status:"held"}]);
  } finally { await db.close(); }
});
