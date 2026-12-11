import assert from "node:assert/strict";
import { readFile,readdir } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { localInput, plannedTime, slots, messageValues, previewMessage } from "./model";

const schedule={ starts_at:"2026-12-16T17:15:00Z",live_link:"https://example.test/live", revision:1 };
test("세 회차의 20개 시점은 한국 날짜를 사용하고 종료 직후는 수동으로 확인한다",()=>{
  assert.deepEqual(["webinar","encore1","encore2"].map(s=>slots.filter(v=>v.session===s).length),[8,7,5]);
  assert.equal(new Set(slots.map(s=>s.id)).size,20);
  assert.equal(localInput(plannedTime("morning",schedule)),"2026-12-17T10:00");
  assert.equal(localInput(plannedTime("six",schedule)),"2026-12-16T20:15");
  assert.equal(localInput(plannedTime("last",schedule)),"2026-12-17T04:45");
  assert.equal(plannedTime("end",schedule),null);
  assert.equal(plannedTime("hour",{...schedule,starts_at:null}),null);
});
test("저장한 시점별 값과 회차 정보를 적용하고 이름은 수신자별로 치환한다",()=>{
  const t={id:"a",name:"시작",code:"start",type:"at",keys:["신청자","강좌명","강의시간","링크"],body:"#{신청자}님 #{강좌명} #{강의시간} #{링크}"};
  const config=messageValues(t,{id:"c",name:"수업",instructor_name:"김강사"},"encore2",schedule,{"링크":"https://example.test/two"});
  assert.deepEqual(config.names,["신청자"]);
  assert.equal(previewMessage(t,config.variables,config.names,"김학생").content,"김학생님 수업 2026-12-17 02:15 https://example.test/two");
  assert.match(previewMessage({...t,body:""},config.variables,config.names,"김학생").content,/신청자 · 김학생/);
});
test("발송 예약은 명단 및 문구 변경을 감지하고 회차·시점·채널별 중복 발송을 막는다",async()=>{
  const db=new PGlite();
  const c="00000000-0000-4000-8000-000000000001",ws="00000000-0000-4000-8000-000000000002",actor="00000000-0000-4000-8000-000000000003";
  try {
    await db.exec(`create role service_role bypassrls;create role anon;create role authenticated;
      create table courses(id uuid primary key,workspace_id uuid,name text,unique(id,workspace_id));
      create table workspace_members(workspace_id uuid,user_id uuid);create table course_free_students(course_id uuid,updated_at timestamptz);
      create table message_templates(id text primary key,workspace_id uuid,is_system boolean,template_code text);
      create table address_book_message_jobs(id uuid primary key default gen_random_uuid(),workspace_id uuid,address_book_id uuid,
        course_job_id uuid, course_job_version int,template_id text,template_code text,provider text,course_name text,target_scope text,
        requested_by uuid,requested_count int,status text,constraint address_message_source_check check(address_book_id is not null or course_job_id is not null));
      grant all on all tables in schema public to service_role;`);
    const file=(await readdir("supabase/migrations")).find(f=>f.endsWith("_webinar_message_schedule.sql"))!;
    await db.exec(await readFile("supabase/migrations/"+file,"utf8"));
    await db.exec(`insert into courses values('${c}','${ws}','demo');insert into workspace_members values('${ws}','${actor}');
      insert into message_templates values('sms',null,true,'t');insert into course_free_students values('${c}','2026-12-10Z');
      insert into webinar_message_drafts(course_id,slot,channel,template_id) values('${c}','webinar.ten','text','sms');set role service_role;`);
    const reserve=(revision:number,version:string,who=actor)=>db.query("select reserve_webinar_message($1,'webinar.ten','text',$2,$3,0,$4,'shoong',$5)",[c,who,revision,version,JSON.stringify([{phone:"01000000000",name:"테스트"}])]);
    await assert.rejects(reserve(2,"2026-12-10Z"));
    await assert.rejects(reserve(1,"2026-12-09Z"),/roster changed/);
    await assert.rejects(reserve(1,"2026-12-10Z",c),/not a member/);
    await reserve(1,"2026-12-10Z");
    await assert.rejects(reserve(1,"2026-12-10Z"),/unique/);
    assert.equal((await db.query("select * from webinar_message_queue")).rows.length,1);
    await db.exec("insert into message_templates values('talk',null,true,'talk-code')");
    await db.query("insert into webinar_message_drafts(course_id,slot,channel,template_id) values($1,'webinar.ten','talk','talk')",[c]);
    await db.query("select reserve_webinar_message($1,'webinar.ten','talk',$2,1,0,'2026-12-10Z','shoong',$3)",[c,actor,'[{"phone":"01000000000","name":"테스트"}]']);
    assert.equal((await db.query("select * from webinar_message_queue")).rows.length,2);
    await db.exec("reset role");
    const change = (await readdir("supabase/migrations")).find(f => f.endsWith("_webinar_text_drafts.sql"))!;
    await db.exec(await readFile("supabase/migrations/"+change,"utf8"));
    const body = "모바일 안내\n다음 줄";
    await db.query("insert into webinar_message_drafts(course_id,slot,channel,text_body) values($1,'encore2.end','text',$2)", [c,body]);
    assert.equal((await db.query<{text_body:string}>("select text_body from webinar_message_drafts where slot='encore2.end'")).rows[0].text_body,body);
    await assert.rejects(db.query("insert into webinar_message_drafts(course_id,slot,channel,text_body) values($1,'encore2.end','talk',$2)", [c,body]), /check constraint/);
    await db.exec("reset role;set role authenticated");
    await assert.rejects(db.query("select * from webinar_message_queue"),/permission denied/);
  } finally { await db.close(); }
});
