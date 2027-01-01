import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";

for (const size of process.env.EMAIL_LOAD ? [3000, 10000, 30000] : [12])
  test("신청자 " + size + "명 예약, 중복 차단, 이벤트와 수신거부", async () => {
    const db = new PGlite();
    const course = randomUUID(),
      template = randomUUID(),
      campaign = randomUUID();
    try {
      await db.exec(`create role anon;create role authenticated;create role service_role;
 create table courses(id uuid primary key,free_webinar_at timestamptz);
 create table course_free_students(course_id uuid,rows jsonb,search_revision uuid);
 insert into courses values('${course}',now()+interval '7 days');
 insert into course_free_students select '${course}',jsonb_agg(jsonb_build_object('email',i||'@example.org','appliedAt',now()-interval '5 minutes')),gen_random_uuid() from generate_series(1,${size}) i;`);
      await db.exec(
        await readFile(
          "supabase/migrations/20261223093000_email_nurturing.sql",
          "utf8",
        ),
      );
      await db.exec(await readFile("supabase/migrations/20261230152601_email_welcome_nurture.sql", "utf8"));
      await db.exec(`insert into email_settings(course_id,paused) values('${course}',false);
 insert into email_templates(id,course_id,content) values('${template}','${course}','{}');
 insert into email_consents(course_id,email,granted_at,source,version,recorded_by) select '${course}',i||'@example.org',now()-interval '5 minutes','test','v1',gen_random_uuid() from generate_series(1,${size - 1}) i;
 insert into email_campaigns(id,course_id,template_id,content,step,due,approved_by)
 values('${campaign}','${course}','${template}','{}','manual:1',now(),gen_random_uuid());
 select email_enqueue();select email_enqueue();`);
      await db.exec(await readFile("supabase/migrations/20270101132922_email_course_colors.sql", "utf8"));
      const other = randomUUID();
      await db.query("insert into courses(id) values($1)",[other]);
      await db.query("insert into email_settings(course_id,highlight_color,button_color) values($1,'#123456','#FFEEDD')",[other]);
      assert.deepEqual((await db.query("select paused,highlight_color,button_color from email_settings order by paused")).rows, [
        {paused:false,highlight_color:"#ffd09a",button_color:"#d6f25b"},
        {paused:true,highlight_color:"#123456",button_color:"#FFEEDD"},
      ]);
      await assert.rejects(db.query("update email_settings set button_color='blue'"),/check constraint/);
      await assert.rejects(db.query("update email_settings set highlight_color='#1234567'"),/check constraint/);
      async function count(where = "true") {
        return (
          await db.query<{ n: number }>(
            "select count(*)::int n from email_jobs where " + where,
          )
        ).rows[0].n;
      }
      assert.equal(await count(), size - 1);
      const selected = randomUUID();
      await db.exec(`insert into email_campaigns(id,course_id,template_id,content,step,due,approved_by,recipient_filter)
        values('${selected}','${course}','${template}','{}','manual:subset',now(),gen_random_uuid(),
        '{"1@example.org":true,"2@example.org":true,"${size}@example.org":true}');
        select email_enqueue(); select email_enqueue();`);
      assert.deepEqual(
        (
          await db.query(
            "select email from email_jobs where campaign_id=$1 order by email",
            [selected],
          )
        ).rows,
        [{ email: "1@example.org" }, { email: "2@example.org" }],
      );
      await db.query("delete from email_campaigns where id=$1", [selected]);
      await db.exec(await readFile("supabase/migrations/20270101141937_fix_email_claim_dispatch_guard.sql", "utf8"));
      // PGlite does not load the production safe-update guard. Check the installed SQL as well as the throttle.
      const definition = await db.query<{body:string}>(
        "select pg_get_functiondef('public.email_claim(integer)'::regprocedure) as body",
      );
      assert.match(definition.rows[0].body, /update public\.email_dispatch\s+set [^;]+where singleton is true;/i);
      const jobs = (
        await db.query<{ id: string; lease: string }>(
          "select * from email_claim(5)",
        )
      ).rows;
      assert.equal(jobs.length, 5);
      assert.equal(
        (await db.query("select * from email_claim(5)")).rows.length,
        0,
      );
      const begin = async (i: number) =>
        (
          await db.query<{ ok: boolean }>(
            `select email_begin('${jobs[i].id}','${jobs[i].lease}','[]',free_webinar_at,activated,'발송 제목','발송 본문') ok from courses cross join email_campaigns`,
          )
        ).rows[0].ok;
      assert.equal(await begin(0), true);
      assert.equal(await begin(0), false);
      await db.exec(`select email_event('${jobs[0].id}','delivered',now(),'evt','message',false);
 select email_event('${jobs[0].id}','accepted',now(),'evt2','message',false);
 select email_event('${jobs[0].id}','delivered',now(),'evt','message',false);`);
      assert.equal(await count("status='delivered'"), 1);
      await db.exec(
        'update email_campaigns set content=\'{"subject":"교체된 제목"}\'',
      );
      assert.equal(
        await count(
          "status='delivered' and sent_subject='발송 제목' and sent_body='발송 본문'",
        ),
        1,
      );
      await db.exec(
        `select email_event('${jobs[1].id}','unsubscribed',now(),'evt3',null,false);`,
      );
      assert.equal(await begin(1), false);
      if (!process.env.EMAIL_LOAD) {
        assert.equal(await begin(2), true);
        await db.exec(`update email_jobs set started=now()-interval '11 minutes' where id='${jobs[2].id}';
          select * from email_claim(1);`);
        assert.equal(await count("status='failed'"), 1);
        assert.equal(await begin(2), false);
        await db.exec(`select email_event('${jobs[2].id}','accepted',now(),'late','recovered',false);
          select email_event('${jobs[2].id}','bounced',now(),'bounce','recovered',true);
          select email_event('${jobs[2].id}','delivered',now(),'delayed','recovered',false);`);
        assert.equal(await count("status='bounced'"), 1);
        await db.exec(`
          insert into email_campaigns(course_id,template_id,content,step,days,at_time,activated,approved_by)
          values ('${course}','${template}','{}','welcome',null,null,now()-interval '1 minute',gen_random_uuid()),
                 ('${course}','${template}','{}','7',7,(now() at time zone 'Asia/Seoul')::time,now()-interval '1 hour',gen_random_uuid()),
                 ('${course}','${template}','{}','15',15,'10:00',now()-interval '30 days',gen_random_uuid());
          select email_enqueue(); select email_enqueue();
        `);
        const stageCount = (step: string) =>
          count(
            "campaign_id in (select id from email_campaigns where step='" +
              step +
              "')",
          );
        assert.equal(await stageCount("welcome"), 0);
        assert.equal(await stageCount("15"), 0);
        // A new approval inside the 30-minute cron grace period must not cause catch-up.
        await db.exec(`
          insert into email_campaigns(course_id,template_id,content,step,days,at_time,activated,approved_by)
          select '${course}','${template}','{}','5',
            (free_webinar_at at time zone 'Asia/Seoul')::date -
              ((now()-interval '1 minute') at time zone 'Asia/Seoul')::date,
            ((now()-interval '1 minute') at time zone 'Asia/Seoul')::time,now(),gen_random_uuid()
          from courses where id='${course}';
          select email_enqueue(); select email_enqueue();
        `);
        assert.equal(await stageCount("5"), 0);
        assert.equal(await stageCount("7"), size - 3);
        const claim = async () =>
          (await db.query("select * from email_sync_claim()")).rows.length;
        assert.equal(await claim(), 0);
        await db.exec("update email_settings set sync_by=gen_random_uuid()");
        assert.equal(await claim(), 1);
        assert.equal(await claim(), 0);
        await db.exec(
          "update email_settings set paused=true,sync_started=null",
        );
        assert.equal(await claim(), 0);
        await db.exec("update email_settings set paused=false");
        const pending = await db.query<{ id: string; email: string }>(
          "select id,email from email_jobs where status='queued' and campaign_id='" +
            campaign +
            "' order by id limit 2",
        );
        const [kept, removed] = pending.rows;
        await db.exec(`
          update email_jobs set attempts=1, leased_until=now()+interval '1 minute' where id='${kept.id}';
          update email_campaigns set activated=now()-interval '2 hours' where step='welcome';
          update course_free_students set rows=(select jsonb_agg(r) from jsonb_array_elements(rows) r where r->>'email'<>'${removed.email}')
           ||jsonb_build_array(jsonb_build_object('email','delayed@example.org','appliedAt',now()-interval '45 minutes')),search_revision=gen_random_uuid();
          select email_enqueue();select email_enqueue();select email_enqueue();
        `);
        assert.equal(
          await count(
            "id='" +
              kept.id +
              "' and status='queued' and attempts=1 and leased_until>now() and revision=(select search_revision from course_free_students)",
          ),
          1,
        );
        assert.equal(
          await count("id='" + removed.id + "' and status='failed'"),
          1,
        );
        assert.equal(await count("email='delayed@example.org'"), 1);
        await db.exec(
          "update email_campaigns set activated=now()-interval '1 minute' where step='welcome';delete from email_jobs where campaign_id in (select id from email_campaigns where step='welcome');",
        );
        await db.exec(`
          update course_free_students set rows=rows||jsonb_build_array(jsonb_build_object('email','new@example.org','appliedAt',now())),search_revision=gen_random_uuid();
          update email_settings set paused=true;
          select email_enqueue();
        `);
        assert.equal(await stageCount("welcome"), 0);
        await db.exec(
          "update email_settings set paused=false;select email_enqueue();select email_enqueue();select email_enqueue();",
        );
        assert.equal(await stageCount("welcome"), 1);
        assert.equal(await stageCount("7"), size - 3);
        await db.exec(
          "update courses set free_webinar_at=free_webinar_at+interval '1 day';select email_enqueue();",
        );
        assert.equal(
          await count(
            "status='queued' and campaign_id in (select id from email_campaigns where step='7')",
          ),
          0,
        );
        assert.equal(await count("status='delivered'"), 1);
      }
      if (process.env.EMAIL_LOAD) {
        await db.exec(`update email_jobs set leased_until=null where status='queued';
 do $$ declare n int;begin loop
 update email_dispatch set available_at=clock_timestamp() where singleton is true;
 with claimed as (select * from email_claim(50))
 select count(*) into n from claimed;
 exit when n=0;
 update email_jobs set status='accepted',sent_at=now() where status='queued' and leased_until is not null;
 end loop;end $$;`);
        assert.equal(await count("status='accepted'"), size - 3);
      }
    } finally {
      await db.close();
    }
  });
