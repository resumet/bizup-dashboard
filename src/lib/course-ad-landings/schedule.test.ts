import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { editSchedule, scheduleInput, stampSchedule } from "./schedule";
import { bulkRequest } from "./dispatch";

test("슝 대량 예약에 시간과 채널별 필드를 전달한다", () => {
  const future = new Date(Date.now() + 600000).toISOString();
  const talk = bulkRequest(true, "notice", 3000, future);
  assert.equal(talk.scheduledAt, future);
  assert.equal(talk.excelRowCount, 3000);
  assert.equal(talk.channelConfig.templatecode, "notice");
  const sms = bulkRequest(false, "text", 200, future, "07000000000");
  assert.equal(sms.channelConfig.templateCode, "text");
  assert.equal(sms.callbackNumber, "07000000000");
  assert.throws(() => bulkRequest(false,"text",1,"bad date"));
});

test("활성화 시각을 보존하고 해제 후에는 새로 계산한다", () => {
  const rows = editSchedule([]);
  assert.equal(rows.length, 5);
  rows[0].lmsEnabled = true;
  const first = stampSchedule(rows, [], "a");
  assert.equal(stampSchedule(rows, first, "b")[0].lmsSince, "a");
  rows[0].lmsEnabled = false;
  assert.equal(stampSchedule(rows, first, "c")[0].lmsSince, null);
  rows[1].time = "25:00";
  assert.ok(!scheduleInput.safeParse(rows).success);
});

test("국내매체 예약 선점, 중복 방지, 해제와 일정 재계산", async () => {
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role; create table courses(id uuid primary key,name text,free_webinar_at timestamptz,free_kakao_room_1_short_link text);");
    for (const file of ["20261213071813_course_ad_landings","20261231001025_domestic_application_notifications","20261231012123_domestic_notification_schedule"]) {
      await db.exec(await readFile("supabase/migrations/" + file + ".sql","utf8"));
    }
    await db.exec(`insert into courses values(gen_random_uuid(),'test',now()+interval '1 day 6 minutes','https://bizup.im/example');
      insert into course_ad_landings(course_id,variant,image_url,published) select id,v,'image',true from courses cross join (values ('domestic'),('google')) variants(v);
      update course_ad_landings set notification_schedule=jsonb_build_array(
        jsonb_build_object('slot','1','time',to_char((now()+interval '6 minutes') at time zone 'Asia/Seoul','HH24:MI'),'lms','abc','lmsSince',now()-interval '2 hours'),
        jsonb_build_object('slot','60','time','10:00','alimtalk','test','alimtalkSince',now()-interval '2 hours'));
      insert into course_ad_applications(course_id,variant,kakao_id,applicant_name,phone,source,medium,campaign,placement,marketing_consent,consent_version,applied_at)
        select course_id,variant,variant||n,'test','01000000000','x','x','x','x',false,'v',now()-interval '55 minutes'
        from course_ad_landings cross join generate_series(1,2) n;`);
    const claim = async () => (await db.query<{ job: { action:string; people: unknown[]; id:string } | null }>("select claim_ad_notice() job")).rows[0].job;
    const a = await claim(), b = await claim();
    assert.equal(a?.people.length,2);
    assert.equal(b?.people.length,2);
    assert.equal(await claim(),null);
    await db.exec("update ad_notice_batches set state='reserved',checked_at=now()-interval '1 minute'; update courses set free_webinar_at=free_webinar_at+interval '1 day'");
    const change = await claim();
    assert.equal(change?.action,"cancel");
    await db.query("select release_cancelled_ad_notice($1)",[change?.id]);
    const next = await claim();
    assert.equal(next?.action,"cancel");
    await db.query("select release_cancelled_ad_notice($1)",[next?.id]);
    assert.equal((await claim())?.people.length,2);
    assert.equal(await claim(),null);
    await db.exec("set role anon");
    await assert.rejects(db.query("select claim_ad_notice()"),/permission denied/);
  } finally { await db.close(); }
});
