import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { PGlite } from "@electric-sql/pglite";
import { slots } from "../webinar-messages/model";
import type { SearchHit } from "./model";

const id=(n:number)=>"92000000-0000-4000-8000-"+String(n).padStart(12,"0");
const team=id(1),otherTeam=id(2),viewer=id(3),other=id(4),course=id(5),remote=id(6);
const base=(c=course)=>"/services/course-operations/"+c+"/webinar-messages";
const slotUrl=(slot:string,channel:string,c=course)=>base(c)+"?slot="+slot+"&channel="+channel;
const allSlots = [
  "webinar.six","webinar.hour","webinar.ten","webinar.start","webinar.half","webinar.later","webinar.last","webinar.end",
  "encore1.morning","encore1.hour","encore1.ten","encore1.start","encore1.half","encore1.later","encore1.end",
  "encore2.hour","encore2.ten","encore2.start","encore2.half","encore2.end",
];
const sensitiveText = "https://fixture.invalid/privatebroadcast 입장코드: 2764 연락 qa-test@example.invalid 010-0000-8753";
const excluded = ["privatebroadcast","2764","qa-test@example.invalid","8753","변수원문비밀","외부미리보기비밀","외부템플릿비밀","비시스템전역비밀"];

export async function testWebinarDraftSearch(db:PGlite) {
  await db.exec(`
    create table webinar_message_drafts(course_id uuid references courses on delete cascade,slot text,channel text,template_id text,
      text_body text,variables jsonb,revision integer default 1,primary key(course_id,slot,channel));
    create table webinar_chat_warmups(course_id uuid references courses on delete cascade,days_before int,body text,
      has_image boolean default false,revision int default 1,primary key(course_id,days_before));
    create table message_templates(id text primary key,workspace_id uuid,name text,template_code text,is_system boolean,send_type text);
    create table message_template_previews(workspace_id uuid,template_id text,body text, primary key(workspace_id,template_id));
    grant select on webinar_message_drafts,webinar_chat_warmups,message_templates,message_template_previews to service_role;
  `);
  await db.query("insert into workspaces(id) values ($1),($2)",[team,otherTeam]);
  await db.query("insert into auth.users(id) values ($1),($2)",[viewer,other]);
  await db.query("insert into workspace_members values ($1,$2,'viewer'),($3,$4,'operator')",[team,viewer,otherTeam,other]);
  await db.query("insert into courses(id,workspace_id,name,instructor_name,status) values ($1,$2,'강의표본','합성강사','ongoing'),($3,$4,'타사강의표본','별도강사','ongoing')",
    [course,team,remote,otherTeam]);
  assert.deepEqual(slots.map(slot=>slot.id),allSlots);
  for (const slot of allSlots) {
    const body = "공통발송회차 "+slot+(slot==="encore1.ten" ? " 일반안내".repeat(600)+" 맨끝문장표본 "+sensitiveText : "");
    await db.query("insert into webinar_message_drafts(course_id,slot,channel,text_body,variables) values ($1,$2,'text',$3,$4)",
      [course,slot,body,{이름:"변수원문비밀"}]);
  }
  await db.query("insert into webinar_message_drafts(course_id,slot,channel,text_body) values ($1,'encore1.ten','text','맨끝문장표본')",[remote]);
  await db.query(`insert into message_templates values
    ('local',$1,'소속알림이름','fixture_local',false,'at'),('global',null,'공용알림이름','fixture_global',true,'at'),
    ('foreign',$2,'외부템플릿비밀','fixture_foreign',false,'at'),('not-system',null,'비시스템전역비밀','fixture_nonsystem',false,'at')`,[team,otherTeam]);
  await db.query(`insert into message_template_previews values
    ($1,'local','소속미리보기본문'),($1,'global',$3),($2,'global','외부미리보기비밀'),($2,'foreign','외부미리보기비밀')`,
    [team,otherTeam,"시스템미리보기표본 "+sensitiveText]);
  for (const [slot,template] of [["encore1.ten","local"],["webinar.start","global"],["encore2.start","foreign"],["encore2.half","not-system"]]) {
    await db.query("insert into webinar_message_drafts(course_id,slot,channel,template_id,variables) values ($1,$2,'talk',$3,$4)",
      [course,slot,template,{이름:"변수원문비밀"}]);
  }
  for (let day=0;day<=5;day++) {
    await db.query("insert into webinar_chat_warmups(course_id,days_before,body) values ($1,$2,$3)",
      [course,day,"예열공통표본 "+day+(day===3?" 예열특정문구 "+sensitiveText:"")]);
  }
  await db.exec(await readFile("supabase/migrations/20261217223653_search_webinar_message_drafts.sql","utf8"));
  const run=(q:string,types:string[]|null=["document"],actor=viewer,ws=team)=>db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query<{reply:{status:number;results?:SearchHit[]}}>(
      "select public.run_dashboard_search($1,$2,$3,$4,100,'[]') reply",[actor,ws,q,types])).rows[0].reply;
  });
  const urls=async(q:string,types:string[]|null=["document"],actor=viewer,ws=team)=>{
    const reply=await run(q,types,actor,ws);
    assert.equal(reply.status,200);
    assert.doesNotMatch(JSON.stringify(reply.results),/https?:\/\/|fixture\.invalid|2764|qa-test|8753|변수원문비밀/);
    return (reply.results??[]).map(h=>h.url).sort();
  };
  assert.deepEqual(await urls("공통발송회차"),allSlots.map(s=>slotUrl(s,"text")).sort());
  assert.deepEqual(await urls("예열공통표본"),Array.from({length:6},(_,i)=>base()+"?warmup="+i));
  assert.deepEqual(await urls("맨끝문장표본",null),[slotUrl("encore1.ten","text")]);
  assert.deepEqual(await urls("예열특정문구"),[base()+"?warmup=3"]);
  for (const key of ["소속알림이름","소속미리보기본문"]) assert.deepEqual(await urls(key),[slotUrl("encore1.ten","talk")],key);
  for (const key of ["공용알림이름","시스템미리보기표본"]) assert.deepEqual(await urls(key),[slotUrl("webinar.start","talk")],key);
  for (const key of excluded) assert.deepEqual(await urls(key),[],key);
  assert.deepEqual(await urls("맨끝문장표본",["course_info","student"]),[]);
  assert.equal((await run("맨끝문장표본",null,other,team)).status,403);
  assert.deepEqual(await urls("맨끝문장표본",null,other,otherTeam),[slotUrl("encore1.ten","text",remote)]);
  await db.query("update webinar_message_drafts set text_body='개정후문구' where course_id=$1 and slot='encore1.ten' and channel='text'",[course]);
  assert.deepEqual(await urls("맨끝문장표본"),[]);
  assert.deepEqual(await urls("개정후문구"),[slotUrl("encore1.ten","text")]);
  await db.query("update message_template_previews set body='바뀐템플릿시안' where workspace_id=$1 and template_id='global'",[team]);
  assert.deepEqual(await urls("시스템미리보기표본"),[]);
  assert.deepEqual(await urls("바뀐템플릿시안"),[slotUrl("webinar.start","talk")]);
  await db.query("delete from webinar_message_drafts where course_id=$1 and slot='encore1.ten'",[course]);
  assert.deepEqual(await urls("개정후문구"),[]);
  assert.deepEqual(await urls("소속미리보기본문"),[]);
  await db.query("delete from webinar_chat_warmups where course_id=$1 and days_before=3",[course]);
  assert.deepEqual(await urls("예열특정문구"),[]);
  await db.query("delete from workspace_members where workspace_id=$1 and user_id=$2",[team,viewer]);
  assert.equal((await run("공통발송회차")).status,403);
}
