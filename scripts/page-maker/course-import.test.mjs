import test from "node:test";
import assert from "node:assert/strict";
import { initialChoices, courseSpecs, buildImport } from "../../page-maker/course-import.mjs";

const first = {id:"first",number:1,date:"2026-12-30",time:"19:30",format:"온라인",title:"기초",details:"첫 수업",different:true};
const course = {id:"course",name:"수업",revision:1,classes:[
  {id:"one",name:"기본반",sessions:[first]},
  {id:"two",name:"심화반",sessions:[{...first,id:"second",different:false},
    {...first,id:"third",number:2,date:"2027-01-06",format:"1:1컨설팅",timeUndecided:true}]}
],options:[{id:"price",name:"기본반",list:3290000,sale:2790000}],gifts:[
  {id:"gift",name:"교재",format:"PDF",valueWon:50000},{id:"blank",name:"실습",format:"기타",valueWon:null}
]};
const make = (type,theme)=>({id:crypto.randomUUID(),type,theme,data:{}});
const specs = courseSpecs(course,{...initialChoices(course),differences:true},"blush");
test("가격 단위와 선물 총액, 다른 회차, 연도별 달력과 미정 시간",()=>{
  assert.equal(initialChoices(course).mapping.one,"price");
  const data = Object.fromEntries(specs.map(s=>[s.key,s.data]));
  assert.equal(data.prices.items[0].after,"279");
  assert.equal(data["gift-heading"].desc,"총 50,000원 상당");
  assert.equal(data["two:sessions"].items.length,1);
  assert.equal(data["two:sessions"].items[0].mode,"consult");
  assert.match(data["two:sessions"].items[0].date,/시간 미정/);
  assert.equal(data["two:calendar"].months.length,2);
  assert.equal(data["two:calendar"].months[1].marks[6],4);
});
test("다시 가져올 때 편집한 제목과 이미지, 테마를 유지하고 선택한 원본만 교체한다",()=>{
  const blocks = structuredClone(buildImport([],course,specs,make));
  const gift = blocks.find(b=>b.type==="benefits");
  gift.data.items[0].title="내 제목";
  gift.data.items[0].image="custom";
  gift.theme="navy";
  const updates = structuredClone(specs.filter(s=>s.key==="gifts"));
  updates[0].data.items[0].title="새 원본";
  updates[0].data.items[0].value="70,000원 상당";
  for (const overwrite of [false,true]) {
    const result = buildImport(blocks,course,updates,make,overwrite);
    assert.equal(result.length,blocks.length);
    const refreshed=result.find(b=>b.id===gift.id);
    assert.equal(refreshed.theme,"navy");
    assert.equal(refreshed.data.items[0].image,"custom");
    assert.equal(refreshed.data.items[0].title,overwrite?"새 원본":"내 제목");
    assert.equal(refreshed.data.items[0].value,"70,000원 상당");
  }
});
