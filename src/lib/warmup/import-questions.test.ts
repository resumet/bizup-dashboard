import test from "node:test";
import assert from "node:assert/strict";
import {parseQuestions,importQuestions,questionExample} from "./import-questions";
import {missionExample} from "./mission-example";
import {validateAiDraft} from "./ai-draft";
import {canComplete,emptyProgress,snapshot,publicView,responses,template,draftSchema} from "./model";

const original=template({id:crypto.randomUUID(),name:"테스트",cohort:"1",instructor_name:"강사",free_webinar_at:"2027-01-01T10:00:00Z",status:"ongoing"});
test("한 줄과 여러 줄 선택지를 함께 인식하고 기존 질문만 교체한다",()=>{
  const groups=parseQuestions(questionExample.replaceAll("\n","\r\n"),7);
  const next=importQuestions(original,groups,true);
  const day=next.days[0],items=day.blocks.filter(b=>responses.includes(b.type));
  assert.ok(draftSchema.safeParse(next).success);
  assert.deepEqual(items.map(b=>[b.type,b.required,b.options.length]),Array(3).fill(["single",true,5]));
  assert.deepEqual(items[1].options,["30만원","50만원","100만원","300만원","500만원 이상"]);
  assert.deepEqual(day.blocks.filter(b=>!responses.includes(b.type)),original.days[0].blocks.filter(b=>!responses.includes(b.type)));
  assert.equal(next.days[1],original.days[1]);
  assert.equal(importQuestions(original,groups,false).days[0].blocks.length,original.days[0].blocks.length+3);
});
test("여러 날짜의 유형과 제목, D-1 예약 유지",()=>{
  const groups=parseQuestions("D-3 목표\n페이지 미션 · 복수 선택\n1. 목표는?\n- 상품/서비스 / 광고\nD-1\n페이지 미션 · O/X\n1. 확인\n정답: O\n해설: 확인했습니다.",7);
  const next=importQuestions(original,groups,true);
  assert.equal(next.days[4].title,"목표");
  assert.deepEqual(next.days[4].blocks.find(b=>b.type==="multi")?.options,["상품/서비스","광고"]);
  assert.equal(next.days[6].blocks.find(b=>b.type==="quiz")?.answer,"O");
  assert.ok(next.days[6].blocks.some(b=>b.type==="intent"));
});
test("번호 누락, 선택지 오류, 날짜 중복은 적용 전에 거절",()=>{
  for(const v of ["2. 질문","1. 질문\n- A","1. 질문\n- A / A","D-7\nD-7","1. 질문\n- A / B\n인식 불가"])assert.throws(()=>parseQuestions(v,7));
});

test("하루치 원문을 D-4에 배치하고 실습 또는 간편 미션을 완료한다",()=>{
  const d=validateAiDraft(importQuestions(original,parseQuestions(missionExample,7),true),original);
  const day=d.days[3];
  assert.equal(day.title,"나도 상품 하나 찾아보기");
  assert.match(day.chat!,/챌린지 링크/);
  assert.match(day.completion!,/^👏 첫 상품/);
  assert.match(day.readings![0].title,/첫 상품 힌트/);
  const fast=day.blocks.find(b=>b.field==="quick_mission")!;
  assert.deepEqual(fast.options,["색상 추가","깊이 확대","뚜껑 교체"]);
  const practice=day.blocks.filter(b=>["product_candidate","product_problem","practice_choice"].includes(b.field));
  assert.equal(practice.length,3);
  assert.equal(practice[0].options.length,7);
  assert.equal(canComplete(day,emptyProgress),false);
  assert.ok(canComplete(day,{...emptyProgress,answers:{[fast.id]:["깊이 확대"]}}));
  assert.ok(canComplete(day,{...emptyProgress,answers:Object.fromEntries(practice.map(b=>[b.id,["상품"]]))}));
  const snap=snapshot({...d,cover:"https://example.org/test.jpg"},{id:"1",name:"강의",cohort:"1",instructor_name:"강사",status:"ongoing",free_webinar_at:"2027-01-01T10:00:00Z"});
  assert.equal(snap.days[3].readings?.length,0);
  assert.equal(publicView(snap,"test",1,false,Infinity).days[3].chat,undefined);
});
