import test from "node:test";
import assert from "node:assert/strict";
import {campaignShare,block,template,publicView,publicReading,snapshot,statusAt,emptyProgress,draftSchema,localTime} from "./model";
import {validateAction,engagement,progressOf,type EventRow} from "./participation";
import {analyze} from "./report";
import {funnel,exportHeaders,exportLine} from "./analytics";

const course={id:crypto.randomUUID(),name:"수동구매대행",cohort:"3",instructor_name:"초코라떼",free_webinar_at:"2027-01-07T10:30:00Z",status:"ongoing"};
const draft=()=>template(course);
test("추가 글은 일차 공개 전에는 숨기고 게시본의 본문만 개별 링크로 제공한다",()=>{
  const d=draft(),day=d.days[1];
  const article={id:crypto.randomUUID(),title:"준비 노트",content:[{
    id:crypto.randomUUID(),type:"rich_text" as const,content:{type:"paragraph" as const,content:[{type:"text" as const,text:"게시된 문단"}]},
  }]};
  day.readings=[article];
  const s=snapshot(draftSchema.parse(d),course);
  const now=Date.parse(day.unlock);
  article.title="변경된 초안";
  assert.equal(publicReading(s,article.id,now-1),null);
  assert.equal(publicReading(s,crypto.randomUUID(),now),null);
  assert.equal(JSON.stringify(publicView(s,"test",1,false,now-1)).includes(article.id),false);
  const view=publicView(s,"test",1,false,now);
  assert.deepEqual(view.days[1].readings,[{id:article.id,title:"준비 노트"}]);
  assert.equal(JSON.stringify(view).includes("게시된 문단"),false);
  assert.deepEqual(publicReading(s,article.id,now),{...article,day:6,title:"준비 노트"});
  d.days[0].readings=[article];
  assert.equal(draftSchema.safeParse(d).success,false);
  delete d.days[0].readings;
  day.readings=[{...article,content:[]}];
  assert.equal(draftSchema.safeParse(d).success,false);
  day.readings=[{...article,content:[{id:crypto.randomUUID(),type:"link",label:"외부 링크",url:"javascript:alert(1)"}]}];
  assert.equal(draftSchema.safeParse(d).success,false);
});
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

test("상품 비교는 상품과 이유를 함께 검증하며 공개 데이터에 해설을 포함하지 않는다",()=>{
  const d=draft(),b=block("comparison");
  d.days[0].blocks.unshift(b);
  const snap=snapshot(draftSchema.parse(d),course),now=Date.parse(course.free_webinar_at);
  assert.equal(publicView(snap,"test",1,false,now).days[0].blocks[0].explanation,undefined);
  const submit=(values:string[])=>validateAction(snap,{id:crypto.randomUUID(),version:1,name:"response",day:7,block:b.id,values},emptyProgress,now);
  assert.equal(submit(["B"]),null);
  assert.equal(submit(["경쟁 강도","B"]),null);
  assert.equal(submit(["B","기타"]),null);
  assert.deepEqual(submit(["B","경쟁 강도"])?.meta,{field:"comparison",values:["B","경쟁 강도"]});
  b.comparison!.reasons=["직감"," 직감"];
  assert.throws(()=>snapshot(d,course),/선택 이유/);
});

test("객관식 채점과 A/B 표, 응답 및 미션 완료 문구를 저장하고 정답을 숨긴다",()=>{
  const d=draft(),day=d.days[0];
  const graded={...block("objective","정답은?",["일","이"]),correctIndex:1,explanation:"설명"};
  const vote={...block("vote","둘 중 하나",["가","나"]),voteRows:[{label:"가격",a:"1,000원",b:"2,000원"}]};
  day.blocks.unshift(graded,vote);
  day.responseMessage="응답 감사합니다.";
  day.completionImage="https://example.org/done.jpg";
  day.completion="오늘도 수고하셨어요.";
  const s=snapshot(draftSchema.parse(d),course);
  const view=publicView(s,"test",1,false,Infinity).days[0];
  assert.equal(view.blocks[0].correctIndex,undefined);
  assert.equal(view.blocks[0].explanation,undefined);
  assert.deepEqual(view.blocks[1].voteRows,vote.voteRows);
  assert.equal(view.responseMessage,day.responseMessage);
  assert.equal(view.completionImage,day.completionImage);
  const send=(b:typeof graded|typeof vote,values:string[])=>validateAction(s,{name:"response",id:crypto.randomUUID(),version:1,day:7,block:b.id,values},emptyProgress,Infinity);
  assert.equal(send(graded,["이"])?.meta?.correct,true);
  assert.equal(send(graded,["일"])?.meta?.correct,false);
  assert.equal(send(vote,["가","나"]),null);
  assert.equal(send(vote,["나"])?.name,"vote_submit");
  assert.ok(d.days.every(day=>day.blocks.filter(b=>b.type==="mission").length===1));
});

test("공유 설정은 게시본에만 반영하고 빈 값은 캠페인과 강의에서 가져온다",()=>{
  const original=draft();
  const cover="https://example.org/course.jpg";
  const og={title:"참여 안내",description:"오늘부터 시작해요",image:"https://example.org/share.jpg"};
  const published=snapshot(draftSchema.parse({...original,og}),course);
  const visible=publicView({...published,cover},"share",1,false);
  assert.deepEqual(campaignShare(visible),og);
  assert.equal(visible.cover,cover);
  assert.deepEqual(campaignShare({...original,cover,subtitle:"부제"}),{title:original.title,description:"부제",image:cover});
  assert.equal(campaignShare({...original,og:{...og,image:""},cover}).image,cover);
  assert.equal(draftSchema.safeParse({...original,og:{...og,image:"javascript:void(0)"}}).success,false);
});
