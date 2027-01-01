import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";

const course = randomUUID(), actor = randomUUID(), template = randomUUID();
const migration = "supabase/migrations/20261230152601_email_welcome_nurture.sql";
const rollback = "scripts/rollback-email-welcome-nurture.sql";

test("기존 발송 이력 보존, 신청별 예약, 승인·동의·일시정지·중복·시작 시각 및 롤백", async () => {
  const db = new PGlite();
  const sql = (path: string) => readFile(path, "utf8");
  const count = async (where: string) =>
    (await db.query<{ n: number }>(`select count(*)::int n from email_jobs j
      join email_campaigns c on c.id=j.campaign_id where ${where}`)).rows[0].n;
  const run = () => db.exec("select email_enqueue();select email_enqueue();select email_enqueue();");
  const claim = async () => {
    await db.exec("update email_dispatch set available_at=now() where singleton is true");
    return (await db.query<{id:string;lease:string;email:string;step:string}>(`
      select j.id,j.lease,j.email,c.step from email_claim(50) j join email_campaigns c on c.id=j.campaign_id
    `)).rows;
  };
  const begin = async (job: {id:string;lease:string}) =>
    (await db.query<{ok:boolean}>(`select email_begin(j.id,$2,'[]',b.free_webinar_at,c.activated,'테스트','본문') ok
      from email_jobs j join email_campaigns c on c.id=j.campaign_id join courses b on b.id=c.course_id
      where j.id=$1`, [job.id,job.lease])).rows[0].ok;
  const history = async () => (await db.query(`select
    (select jsonb_agg(to_jsonb(c)-'delay_minutes' order by step) from email_campaigns c where step<>'welcome_nurture') campaigns,
    (select jsonb_agg(t order by id) from email_templates t where id='${template}') drafts,
    (select jsonb_agg(e) from email_events e) events,
    (select jsonb_agg(j) from email_jobs j where email='history@example.org') jobs,
    (select jsonb_agg(x order by id) from email_consents x) consents`)).rows;
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role;
      create schema auth;create table auth.users(id uuid primary key);
      insert into auth.users values('${actor}');
      create table courses(id uuid primary key,free_webinar_at timestamptz);
      create table course_free_students(course_id uuid,rows jsonb,search_revision uuid);
      insert into courses values('${course}',now()+interval '1 hour');
      insert into course_free_students select '${course}',jsonb_agg(jsonb_build_object(
        'email',e||'@example.org','customerId',customer,'applicantId',e,
        'appliedAt',now()-age*interval '1 minute')),gen_random_uuid()
        from (values ('new',2,'new'),('no',2,'no'),('old',90,'old'),('late',2,'late'),
          ('blocked',2,'blocked'),('dup',2,'dup'),('DUP',2,'dup'),('alt',2,'new'),
          ('ready',15,'ready'),('revoke',15,'revoke')) as p(e,age,customer);`);
    await db.exec(await sql("supabase/migrations/20261223093000_email_nurturing.sql"));
    await db.exec(await sql("supabase/migrations/20261224030000_email_setup_api.sql"));
    await db.exec(`insert into email_settings(course_id,paused) values('${course}',false);
      insert into email_templates(id,course_id,content,draft_schedule) values
        ('${template}','${course}','{"subject":"이전 소개"}','{"step":"welcome","days":0,"time":"10:00:00"}');
      insert into email_campaigns(course_id,template_id,step,content,activated,approved_by)
        values('${course}','${template}','welcome','{"subject":"신청 완료"}',now()-interval '30 minutes','${actor}');
      insert into email_jobs(course_id,campaign_id,applicant,email,due,status,template_id,content_title,sent_at)
        select course_id,id,'old','history@example.org',now(),'delivered',template_id,'기존 발송',now() from email_campaigns;
      insert into email_events(job_id,kind) select id,'open' from email_jobs;
      insert into email_suppressions(email,reason) values ('blocked@example.org','complained');
      insert into email_consents(course_id,email,granted_at,source,version,recorded_by)
        select '${course}',e||'@example.org',now()-interval '20 minutes','test','v1','${actor}'
        from unnest(array['new','old','blocked','dup','alt','ready','revoke']) e;`);
    const prior = await history();
    await db.exec(await sql(migration));
    await db.exec(await sql("supabase/migrations/20270101141937_fix_email_claim_dispatch_guard.sql"));
    await db.exec(await sql(rollback));
    await db.exec(await sql(migration));
    assert.deepEqual(await history(),prior);
    await db.exec(`insert into email_setup_keys values('${course}',repeat('a',64),'${actor}',now()+interval '1 hour');
      select save_email_setup(repeat('a',64),'${course}',
        '[{"version":null,"schedule":{"step":"welcome_nurture","days":0,"time":"10:00:00","delayMinutes":10},"content":{"subject":"승인 대기"}}]');
    `);
    await run();
    const stage = "step='welcome_nurture'";
    assert.equal(await count(stage),0);
    assert.equal(await count("step='welcome' and email='no@example.org'"),1);
    assert.equal(await count("step='welcome' and email='new@example.org'"),1);
    // Simulate an explicit approval. No SES or external database is connected.
    await db.exec(`insert into email_campaigns(course_id,template_id,step,content,delay_minutes,activated,approved_by)
      select course_id,id,'welcome_nurture',content,10,now()-interval '30 minutes','${actor}' from email_templates
      where draft_schedule->>'step'='welcome_nurture';
      update email_settings set paused=true;`);
    await assert.rejects(db.exec("update email_campaigns set delay_minutes=-1 where "+stage));
    await run();
    assert.equal(await count(stage),0);
    await db.exec("update email_settings set paused=false");
    await run();
    assert.equal(await count(stage),3);
    assert.equal(await count(stage+" and email in ('old@example.org','no@example.org','blocked@example.org','dup@example.org','late@example.org')"),0);
    assert.equal(await count(stage+" and j.applicant='id:new' and j.due between now()+interval '7 minutes' and now()+interval '8 minutes'"),1);
    await db.exec(`insert into email_consents(course_id,email,granted_at,source,version,recorded_by)
      values('${course}','late@example.org',now(),'test','v1','${actor}');`);
    await run();
    assert.equal(await count(stage+" and email='late@example.org'"),1);
    await db.exec(`update course_free_students set search_revision=gen_random_uuid();
      select save_email_setup(repeat('a',64),'${course}',jsonb_build_array(jsonb_build_object(
        'version',updated_at,'schedule',draft_schedule,'content',jsonb_build_object('subject','수정 초안'))))
        from email_templates where draft_schedule->>'step'='welcome_nurture';`);
    await run();
    assert.equal(await count(stage),4);
    assert.equal(await count(stage+" and c.content->>'subject'='승인 대기'"),4);
    const jobs = await claim();
    const ready = jobs.find(j=>j.step==="welcome_nurture" && j.email==="ready@example.org")!;
    const revoke = jobs.find(j=>j.step==="welcome_nurture" && j.email==="revoke@example.org")!;
    assert.equal(jobs.filter(j=>j.email==="late@example.org").length,1);
    await db.exec("update email_settings set paused=true");
    assert.equal(await begin(ready),false);
    await db.exec("update email_settings set paused=false;delete from email_consents where email='revoke@example.org'");
    assert.equal(await begin(revoke),false);
    assert.equal(await begin(ready),true);
    assert.equal(await begin(ready),false);
    await db.exec(`select email_event('${ready.id}','accepted',now(),'accepted','mock',false);
      update course_free_students set search_revision=gen_random_uuid();`);
    await run();
    assert.equal(await count(stage+" and email='ready@example.org' and j.status='accepted'"),1);
    // A new approval must not let an older pending job receive the newly approved content.
    await db.exec("update email_campaigns set activated=now(),processed=null,delay_minutes=20 where "+stage);
    await run();
    assert.equal(await count(stage+" and j.status='queued'"),0);
    assert.equal(await count(stage+" and j.status='accepted'"),1);
    await db.exec(`update courses set free_webinar_at=now()+interval '5 minutes';
      update course_free_students set search_revision=gen_random_uuid(),
        rows=rows||jsonb_build_array(jsonb_build_object('email','near@example.org','appliedAt',now()));
      insert into email_consents(course_id,email,granted_at,source,version,recorded_by)
        values('${course}','near@example.org',now(),'test','v1','${actor}');`);
    await run();
    assert.equal(await count("step='welcome' and j.email='near@example.org'"),1);
    assert.equal(await count(stage+" and j.email='near@example.org'"),0);
    await db.exec("update courses set free_webinar_at=now()-interval '1 second';update email_jobs set leased_until=now()");
    assert.equal((await claim()).length,0);
    await run();
    assert.equal(await count(stage+" and j.status='queued'"),0);
    await assert.rejects(db.exec(await sql(rollback)),/Disable welcome_nurture/);
    await db.exec("rollback;update email_campaigns set enabled=false where "+stage);
    const before = await history();
    await db.exec(await sql(rollback));
    assert.deepEqual(await history(),before);
    assert.equal(await count(stage+" and j.status='accepted'"),1);
    await db.exec(await sql(migration));
    assert.equal(await count(stage+" and c.enabled"),0);
  } finally {
    await db.close();
  }
});
