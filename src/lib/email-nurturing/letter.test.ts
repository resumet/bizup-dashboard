import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFile,readdir} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import {fullLetterSchema,readingUrl,liveUrl} from "./full-letter";
import {renderMail} from "./render";

test("강의별 기본색, 표 강조, 개별 버튼 우선순위와 잘못된 색상 대체",async()=>{
 const id=randomUUID();
 const course={name:"강의",id,instructor_name:null,free_webinar_at:null};
 const body=["**문구**","[표 #101010 #ffffff #eeeeee]","가 | 나 | 다","**표** | 중간 | 끝","[/상자]",
   "[버튼:기본]({{group_chat_link}})","[버튼#123456:지정]({{group_chat_link}})"].join("\n");
 const render=(highlight_color:string,button_color:string,token?:string)=>renderMail(
   {subject:"안내",preview:"",body},course,{chat:"https://example.org",application:"",paused:true,highlight_color,button_color},
   "수강생","https://example.org",true,token);
 for(const token of [undefined,id]){
   const {html}=await render("#ffddee","#1257ab",token);
   assert.match(html,/gradient\(transparent 58%, #ffddee 58%\)/);
   assert.match(html,/background-color:#ffddee/);
   assert.match(html,/background-color:#1257ab;color:#ffffff/);
   assert.match(html,/background-color:#123456/);
 }
 assert.match((await render("#101010","#ffffaa")).html,/background-color:#101010;color:#ffffff/);
 const fallback=await render("red;display:none","invalid");
 assert.match(fallback.html,/#ffd09a/);
 assert.match(fallback.html,/#d6f25b/);
});
test("레터 편집 요소, 버튼별 색상과 신청 추적",async()=>{
 const id=randomUUID();
 const url=readingUrl("https://example.org",id);
 const body=["**강조**","[비교]","이전","[이후]","개선","[/상자]","[질문]","첫 질문","다음 질문","[/상자]",
 "[표 #1d2455 #d6f25b #f3f5ff]","배운 것 | 실행 | 결과","주제 | 방법 | 성과","[/상자]",
 "[버튼#123456:레터 전체 읽기]("+url+")","[버튼:무료강의 단톡방에서 만나기]({{group_chat_link}})"].join("\n");
 const rendered=await renderMail({subject:"레터",preview:"",body},{name:"강의",id,instructor_name:"강사",free_webinar_at:null},{application:"",chat:"https://example.org/chat",paused:false},"수강생","https://example.org",true,id);
 for(const text of ["#ffd09a","BEFORE","AFTER","Q2.","#123456","#d6f25b","#1d2455","결과"])assert.ok(rendered.html.includes(text),text);
 assert.deepEqual(rendered.links,[url,"https://example.org/chat"]);
 const signup="https://www.bizupclass.com/free-courses/"+id+"?channel=organic&media=abc";
 const to=new URL(liveUrl(signup,id,{...Object.fromEntries(new URL(url).searchParams),bizup_click_id:id}));
 for(const [name,value] of Object.entries({auto_click:"true",channel:"organic",media:"abc",utm_source:"bizupclass",utm_medium:"email",bizup_click_id:id}))assert.equal(to.searchParams.get(name),value);
 assert.equal(liveUrl("https://example.org/",id,{}),"");
 assert.ok(fullLetterSchema.safeParse({title:"레터",signup,color:"#ff2200",label:"신청",content:[{type:"paragraph",id,content:"본문"}]}).success);
});
test("레터 초안과 공개본 분리 및 익명 직접 접근 차단",async()=>{
 const db=new PGlite();
 try{
 const file=(await readdir("supabase/migrations")).find(name=>name.endsWith("_email_letter_snapshots.sql"));
 await db.exec("create role anon;create role authenticated;create role service_role;create table courses(id uuid primary key);insert into courses values(gen_random_uuid())");
 await db.exec(await readFile("supabase/migrations/"+file,"utf8"));
 await db.exec(`insert into email_full_letters(course_id,draft,updated_by) select id,'{"title":"공개"}',gen_random_uuid() from courses;
 update email_full_letters set published=draft;
 update email_full_letters set draft='{"title":"수정"}';`);
 assert.equal((await db.query<{title:string}>("select published->>'title' title from email_full_letters")).rows[0].title,"공개");
 await db.exec("set role anon");
 await assert.rejects(db.query("select * from email_full_letters"),/permission denied/);
 await assert.rejects(db.query("select * from email_letter_snapshots"),/permission denied/);
 }finally{await db.close();}
});
