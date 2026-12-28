import test from "node:test";
import assert from "node:assert/strict";
import { availableName, exampleFrom, fillTemplate, giftGroups, styleAll } from "../../page-maker/project-template.mjs";

test("모션 배너의 강사명과 기수만 강의 정보로 교체한다", () => {
  const promo = {type:"promo", accent:"#123456", data:{teacher:"이전",round:"2",seats:"20",line1:"O기 모집"}};
  const hero = {type:"hero",data:{title:"첫 화면"}};
  const [banner, firstScreen] = buildImport([promo,hero],{instructor:"새 강사",cohort:"3"},[]);
  assert.deepEqual(banner,{...promo,data:{...promo.data,teacher:"새 강사",round:"3"}});
  assert.equal(promo.data.round,"2");
  assert.equal(firstScreen,hero);
});
import { initialChoices, courseSpecs, buildImport, cleanBullets, openingBlocks, classSources, prependCurriculum } from "../../page-maker/course-import.mjs";

test("기본반 8회차를 프리미엄반 2회차 앞에 독립적으로 복사한다", () => {
  const base = Array.from({length:8}, (_,i)=>({sourceId:String(i),week:(i+1)+"회차",title:"기본"+i,bullets:["내용"]}));
  const extra = [{sourceId:"a",title:"심화1"},{sourceId:"b",title:"심화2"}];
  const result = prependCurriculum(base,extra);
  assert.deepEqual(result.map(row=>row.title),[...base,...extra].map(row=>row.title));
  assert.ok(result.slice(0,8).every(row=>!("sourceId" in row)));
  assert.deepEqual(result.slice(8),extra);
  result[0].bullets.push("수정");
  assert.deepEqual(base[0].bullets,["내용"]);
  assert.equal(base[0].sourceId,"0");
});

test("다른 반 일정에서 수업 설명만 가져오고 빈 설명과 자기 자신은 선택지에서 제외한다", () => {
  const target = {type:"calendar",id:"premium",data:{legend2:"기존"}};
  const source = {type:"calendar",id:"base",templateKey:"base:calendar",data:{legend1:"온라인",legend6:"복합",months:[{}]}};
  const options = classSources([target,source,{type:"calendar",id:"blank",data:{}},
    {type:"label",templateKey:"base:name",data:{text:"기본반"}}],target);
  assert.deepEqual(options.map(o=>o.name),["기본반"]);
  assert.deepEqual(options[0].descriptions,{legend1:"온라인",legend2:"",legend3:"",legend4:"",legend5:"",legend6:"복합"});
});

const first = {id:"first",number:1,date:"2026-12-30",time:"19:30",format:"온라인",title:"기초",details:"첫 수업",different:true};
const course = {id:"course",name:"수업",revision:1,classes:[
  {id:"one",name:"기본반",sessions:[first]},
  {id:"two",name:"심화반",sessions:[{...first,id:"second",different:false},
    {...first,id:"third",number:2,date:"2027-01-06",format:"1:1컨설팅",timeUndecided:true}]}
],options:[{id:"price",name:"기본반",list:3290000,sale:2790000}],gifts:[
  {id:"gift",name:"교재",format:"PDF",valueWon:50000},{id:"blank",name:"실습",format:"기타",valueWon:null}
]};
const make = (type,theme,defaults={})=>({id:crypto.randomUUID(),type,theme,data:structuredClone(defaults)});
const specs = courseSpecs(course,{...initialChoices(course),differences:true},"blush");
test("같은 제목의 파일은 첫 빈 번호로 분리한다",()=>{
  assert.equal(availableName("강의",["강의","강의 (1)"]),"강의 (2)");
  assert.equal(availableName("강의",["강의","강의 (2)"]),"강의 (1)");
});
test("템플릿은 원본과 독립적이며 블록 순서, 디자인 및 새 강의 데이터를 반영한다",()=>{
  const blocks=buildImport([],course,specs,make);
  const price=blocks.shift();
  blocks.push({...price,padTop:135,radius:12,accent:"#444444",data:{...price.data,priceSize:"188"}});
  blocks.unshift({type:"text",data:{text:"머리말"}});
  const template={name:"예시",blocks};
  const next={...course,id:"next",name:"다른 강의",classes:course.classes.map(c=>({...c,id:c.id+"-new"})),
    options:[{...course.options[0],sale:1000000}]};
  const example=exampleFrom(template,()=>crypto.randomUUID());
  assert.ok(!example.blocks.some(b=>b.courseSource));
  example.blocks[0].data.text="변경";
  assert.equal(blocks[0].data.text,"머리말");
  const generated=buildImport([],next,courseSpecs(next,initialChoices(next),"blush"),make);
  const filled=fillTemplate(template,generated,()=>crypto.randomUUID());
  assert.deepEqual(filled.map(b=>b.type),blocks.map(b=>b.type));
  assert.equal(filled.at(-1).data.priceSize,"188");
  assert.equal(filled.at(-1).data.items[0].after,"100");
  assert.equal(filled.at(-1).padTop,135);
  assert.equal(filled.at(-1).radius,12);
  assert.equal(filled.find(b=>b.courseSource?.key==="one-new:curriculum-heading").data.small,next.name);
  const styled=styleAll(filled,{theme:"navy",accent:"#011223",top:"0",bottom:"90"});
  assert.ok(styled.every(b=>b.theme==="navy" && b.accent==="#011223" && b.padTop===0 && b.padBottom===90));
  assert.equal(filled.at(-1).accent,"#444444");
  const groups=giftGroups(specs,[{type:"benefits",data:{items:[{}]}},{type:"benefits",data:{items:[{}]}}]);
  assert.deepEqual(groups.filter(s=>s.type==="benefits").map(s=>s.data.items.length),[1,1]);
});
test("커리큘럼 줄 앞 기호만 제거하고 강조, 소수점과 본문 기호를 보존한다",()=>{
  assert.equal(cleanBullets("  - 실전\n* 도구\n·전략\n10. 과제\n(2) 실습\n1.5배 · 성장\n*중요* 안내"),
    "실전\n도구\n전략\n과제\n실습\n1.5배 · 성장\n*중요* 안내");
});
test("프로그램 이용권과 편집된 모션 배너·첫 화면을 유지한다",()=>{
  const data = {...course,gifts:[{id:"g",name:"구독권",format:"프로그램 이용권"}]};
  assert.equal(courseSpecs(data,initialChoices(data),"blush").find(s=>s.key==="gifts").data.items[0].format,"license");
  const opening = [{type:"promo",data:{line1:"행사"}},{type:"hero",data:{lines:"제목"}}];
  const result = openingBlocks({blocks:[...opening,...specs]},make,"navy");
  assert.deepEqual(result,opening);
  assert.notEqual(result[0].data,opening[0].data);
});
test("가격 단위와 선물 총액, 다른 회차, 연도별 달력과 미정 시간",()=>{
  assert.equal(initialChoices(course).mapping.one,"price");
  const data = Object.fromEntries(specs.map(s=>[s.key,s.data]));
  assert.equal(data.prices.items[0].after,"279");
  assert.deepEqual(data["gift-heading"],{eyebrow:"ONLY FOR MEMBERS",image:"builtin:gift",badge:"SPECIAL OFFER",
    small:"유료 수강생만을 위한",title:"특별혜택 *2가지*",desc:"총 *5만원* 상당의 자료를 수강생에게만 드립니다."});
  assert.deepEqual(data["one:curriculum-heading"],{small:course.name});
  assert.deepEqual(data["two:curriculum-heading"],{small:course.name});
  assert.equal(data["two:sessions"].items.length,1);
  assert.equal(data["two:sessions"].items[0].mode,"consult");
  assert.match(data["two:sessions"].items[0].date,/시간 미정/);
  assert.equal(data["two:calendar"].months.length,2);
  assert.equal(data["two:calendar"].months[1].marks[6],4);
});
test("기존 문서의 누락된 제목과 유의사항을 순서대로 복원하고 편집한 문구는 유지한다",()=>{
  const legacy = specs.filter(s=>!s.key.endsWith(":notice") && !s.key.endsWith(":curriculum-heading") && s.key!=="gift-label")
    .map(s=>s.key==="gift-heading"?{...s,data:{small:"수업",title:"수강생 특별혜택 2가지",desc:"총 50,000원 상당"}}:s);
  const blocks=buildImport([],course,legacy,make);
  const restored=buildImport(blocks,course,specs,make);
  assert.deepEqual(restored.map(b=>b.courseSource.key),specs.map(s=>s.key));
  assert.equal(restored.find(b=>b.courseSource.key==="gift-heading").data.badge,"SPECIAL OFFER");
  const notice=restored.find(b=>b.type==="notice");
  assert.equal(notice.data.items.length,2);
  notice.data.items[0].text="별도 안내";
  const again=buildImport(restored,course,specs,make);
  assert.equal(again.length,restored.length);
  assert.equal(again.find(b=>b.type==="notice").data.items[0].text,"별도 안내");
});
test("공통 제목을 보존하고 누락된 클래스 제목만 해당 반 바로 앞에 추가한다",()=>{
  const old = buildImport([],course,specs.filter(s=>s.key!=="two:curriculum-heading"),make);
  const heading = old.find(b=>b.courseSource.key==="one:curriculum-heading");
  heading.courseSource.key="curriculum-heading";
  heading.data={small:"편집한 제목",title:"강의 커리큘럼",image:"custom",titleGap:"38"};
  const result=buildImport(old,course,specs,make);
  assert.deepEqual(result.map(b=>b.courseSource.key),specs.map(s=>s.key));
  assert.deepEqual(result.find(b=>b.id===heading.id).data,heading.data);
  const second=specs.filter(s=>s.key.startsWith("two:"));
  assert.equal(buildImport(result,course,second,make).length,result.length);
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
