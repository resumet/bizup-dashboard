import test from "node:test";
import assert from "node:assert/strict";
import {block,template,publicView,snapshot,statusAt,emptyProgress,draftSchema,localTime} from "./model";
import {validateAction,engagement,progressOf,type EventRow} from "./participation";
import {analyze} from "./report";
import {funnel,exportHeaders,exportLine} from "./analytics";

const course={id:crypto.randomUUID(),name:"수동구매대행",cohort:"3",instructor_name:"초코라떼",free_webinar_at:"2027-01-07T10:30:00Z",status:"ongoing"};
const draft=()=>({...template(course),cover:"https://example.org/image.webp"});
test("한국시간 자정 기준 공개, 잠긴 콘텐츠 및 퀴즈 정답 비노출",()=>{
  const s=snapshot(draft(),course);
  assert.equal(localTime(s.days[0].unlock),"2026-12-31T00:00");
  assert.equal(localTime(s.days[6].unlock),"2027-01-06T00:00");
  const now=Date.parse(s.days[0].unlock);
  const p=publicView(s,"choco-3",1,false,now);
  assert.ok(!p.days[0].locked&&p.days[1].locked);
  assert.equal(p.days[1].blocks.length,0);
  const quiz=s.days[1].blocks[0];
  const open=publicView(s,"choco-3",1,false,now+86400000);
  assert.equal(open.days[1].blocks[0].answer,undefined);
  assert.equal(open.days[1].blocks[0].explanation,undefined);
  const a={version:1,id:crypto.randomUUID(),day:6,block:quiz.id,name:"response" as const,values:["X"]};
  assert.equal(validateAction(s,a,emptyProgress,now),null);
  assert.equal(validateAction(s,a,emptyProgress,now+86400000)?.meta?.correct,true);
  assert.equal(validateAction(s,{...a,values:["Y"]},emptyProgress,now+86400000),null);
  assert.equal(statusAt({status:"scheduled",scheduled_at:s.days[0].unlock},now),"published");
});
test("게시 검증 및 미션 선행 응답, 영상 70% 시청 조건",()=>{
  assert.ok(!draftSchema.safeParse({...draft(),cover:"javascript:alert(1)"}).success);
  const d=draft();
  d.days[0].blocks[1].options=["a","a "];
  assert.throws(()=>snapshot(d,course),/선택지/);
  const s=snapshot(draft(),course);
  const video={...block("video"),required:true};
  const day=s.days[0]; day.blocks.unshift(video);
  const a={version:1,id:crypto.randomUUID(),day:7,block:day.blocks.at(-1)!.id,name:"mission_complete" as const};
  const now=Date.parse(s.eventAt);
  assert.equal(validateAction(s,a,emptyProgress,now),null);
  const answers=Object.fromEntries(day.blocks.filter(b=>b.required&&b!==video).map(b=>[b.id,[b.options[0]]]));
  assert.equal(validateAction(s,a,{...emptyProgress,answers},now),null);
  const saved=validateAction(s,{...a,name:"video_70",block:video.id},emptyProgress,now)!;
  assert.equal(saved.name,"video_progress");
  const p=progressOf([{...row(saved.name),block_id:video.id,metadata:saved.meta!}],false);
  assert.ok(validateAction(s,a,{...p,answers},now));
});
function row(event_name:string):EventRow{
  return {id:crypto.randomUUID(),visitor_id:"a",day_number:7,block_id:"block",created_at:"2026-12-31T10:30:00Z",question_status:"미확인",metadata:{},event_name};
}
test("동일 계정의 익명 기록 통합, 중복 가점 방지, 전환과 다운로드 일치",()=>{
  const v={id:"a",kakao_id:"100",name:"테스트",phone:"01000000000",email:null,first_source:"kakao_d7",last_source:"direct",first_seen_at:"2026-12-31T10:30:00Z",last_seen_at:"2027-01-01T10:30:00Z"};
  const events=[{...row("campaign_enter"),metadata:{source:"kakao_d7"}},row("day_open"),row("survey_submit"),row("mission_complete")];
  assert.deepEqual(engagement([...events,...events],false,false,false),{score:8,temperature:"WARM"});
  const attendance=[{kakao_id:null,phone:"+82 10-0000-0000",attended_at:course.free_webinar_at}];
  const paid=[{phones:[v.phone],emails:[],name:"테스트",day:"2027-01-08",revenue:120000}];
  const r=analyze([v,{...v,id:"b"}],[...events,...events.map(e=>({...e,visitor_id:"b"}))],attendance,paid);
  assert.equal(r.people.length,1);
  assert.equal(r.people[0].score,43);
  assert.equal(r.people[0].temperature,"HOT");
  assert.equal(r.people[0].conversions.length,2);
  assert.equal(r.links[0].count,1);
  assert.equal(exportLine("캠페인",r.people[0]).length,exportHeaders.length);
  assert.equal(funnel(r.people,draft().days,Date.parse(v.first_seen_at))[1].drop,0);
  const other=analyze([v,{...v,id:"b",kakao_id:"101"}],events,attendance,paid);
  assert.equal(other.metrics.paid+other.metrics.attended,0);
});
