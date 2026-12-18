import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { SearchHit } from "./model";

const id=(n:number)=>"c6300000-0000-4000-8000-"+String(n).padStart(12,"0");
const team=id(1),remote=id(2),user=id(3),outsider=id(4),globalId="공통/봄:🚀",localId="work-template/서울",remoteId="other";
const digest=(value:string)=>createHash("sha256").update(value,"utf8").digest("hex");
const migration=(name:string)=>readFile("supabase/migrations/"+name+".sql","utf8");
type Reply={status:number;template_hits?:SearchHit[]};

test("메시지 템플릿의 이름·코드·변수 및 작업공간별 미리보기는 승인된 검색에만 제공된다",async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
    create schema search_private;grant usage on schema search_private to service_role;
    create table workspaces(id uuid primary key,is_primary boolean);
    create table workspace_members(user_id uuid,workspace_id uuid,role text);
    create table public.courses(id uuid,workspace_id uuid,name text,instructor_name text,instructor_nickname text,cohort text,free_webinar_at timestamptz);
    create table public.message_templates(id text primary key,workspace_id uuid,name text,template_code text,send_type text,applicant_variable text,course_variable text,variable_names jsonb,is_system boolean,created_at timestamptz default now());
    create table public.message_template_previews(template_id text,workspace_id uuid,body text);
    create table public.fixture_limits(allowed boolean);insert into public.fixture_limits values(true);
    grant select on all tables in schema public to service_role;
    create function public.consume_dashboard_search_request(actor uuid) returns boolean language sql stable as $$ select allowed from public.fixture_limits $$;
    create function search_private.course_link_fields(c public.courses) returns table(col text,label text,anchor text,registered boolean) language sql stable as $$ select null::text,null::text,null::text,false where false $$;
    create table search_private.common_link_catalog(singleton boolean,revision text,entries jsonb);
    grant select on search_private.common_link_catalog to service_role;
    create function search_private.common_link_revision() returns text language sql stable as $$select 'default'::text$$;`);
  for(const fn of ["public.search_dashboard_keywords(uuid,uuid,text,text[],int)","search_private.operational_hits(uuid,text,text[],int)","search_private.daily_ad_hits(uuid,text,int)","search_private.student_roster_hits(uuid,text,int)"]) {
    await db.exec(`create function ${fn} returns table(source_type text,source_id text,title text,snippet text,url text,score int)
      language sql stable as $$select null::text,null::text,null::text,null::text,null::text,0 where false$$`);
  }
  const base=await migration("20261217192212_integrated_keyword_search");
  for(const name of ["compact","plain"]){
    const ddl=base.match(new RegExp("create function search_private\\."+name+"\\(value text\\)[\\s\\S]+?\\$\\$;"));
    assert.ok(ddl);
    await db.exec(ddl[0]);
  }
  const drafts=await migration("20261217223653_search_webinar_message_drafts");
  await db.exec(drafts.slice(0,drafts.indexOf("create view search_private.webinar_draft_search")));
  const prior=await migration("20261217231801_search_student_rosters_by_status");
  await db.exec(prior.slice(prior.indexOf("create or replace function public.run_dashboard_search")));
  await db.exec(await migration("20261218002000_search_message_templates"));
  await db.query("insert into workspaces values ($1,true),($2,false)",[team,remote]);
  await db.query("insert into workspace_members values ($1,$2,'operator'),($3,$4,'viewer')",[user,team,outsider,remote]);
  for(const [key,ws,name,code,mode] of [[globalId,null,"공통출석안내","COMMON-A1","at"],[localId,team,"지역신청안내","LOCAL-B2","lms"],[remoteId,remote,"타공간양식","OTHER-C3","sms"]]){
    await db.query(`insert into message_templates(id,workspace_id,name,template_code,send_type,applicant_variable,course_variable,variable_names,is_system)
      values($1,$2,$3,$4,$5,'신청표본변수','수업표본변수','["대체정보변수"]'::jsonb,$6)`,[key,ws,name,code,mode,ws===null]);
  }
  const privateText="https://fixture.invalid/hidden-template mail@fixture.invalid 010-0000-1369 비밀번호: templatepass";
  await db.query(`insert into message_template_previews values ($1,$2,$3),($1,$4,'상대공간미리보기'),($5,$2,'로컬미리보기')`,
    [globalId,team,"우리공간미리보기 "+privateText,remote,localId]);
  const run=(q:string,types:string[]|null=["template"],person=user,ws=team,limit=20)=>db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query<{data:Reply}>("select public.run_dashboard_search($1,$2,$3,$4,$5,'[]') data",[person,ws,q,types,limit])).rows[0].data;
  });
  const expect=async(q:string,keys:string[],person=user,ws=team,types:string[]|null=["template"])=>{
    const reply=await run(q,types,person,ws);
    assert.equal(reply.status,200);
    const hits=reply.template_hits??[];
    assert.deepEqual(hits.map(hit=>hit.source_id).sort(),keys.map(key=>"template:"+digest(key)).sort(),q);
    for(const hit of hits){
      assert.equal(hit.source_type,"template");
      assert.equal(hit.url,"/services/message-automation/templates?template="+hit.source_id.slice("template:".length)+"&workspace="+ws+"#selected-template-preview");
      assert.doesNotMatch(JSON.stringify(hit),/fixture\.invalid|templatepass|hidden-template|010-?0000-?1369/);
    }
  };
  for(const query of ["공통출석","COMMON-A1","알림톡","우리공간미리보기"]) await expect(query,[globalId]);
  await expect("대체정보변수",[globalId,localId]);
  await expect("지역신청안내",[localId],user,team,null);
  await expect("지역신청안내",[localId],user,team,["course","template"]);
  await expect("로컬미리보기",[localId]);
  for(const query of ["상대공간미리보기","타공간양식","hidden-template","mail@fixture.invalid","010-0000-1369","templatepass"]) await expect(query,[]);
  await expect("상대공간미리보기",[globalId],outsider,remote);
  await expect("우리공간미리보기",[],outsider,remote);
  await expect("로컬미리보기",[],outsider,remote);
  await expect("공통출석",[],user,team,["course"]);
  assert.equal((await run("공통출석",null,outsider,team)).status,403);
  await db.exec("update fixture_limits set allowed=false");
  assert.deepEqual(await run("공통출석"),{status:429});
  await db.exec("update fixture_limits set allowed=true");
  await db.query("update message_template_previews set body='교체미리보기' where template_id=$1 and workspace_id=$2",[globalId,team]);
  await expect("교체미리보기",[globalId]);
  await expect("우리공간미리보기",[]);
  await db.query("delete from message_templates where id=$1",[localId]);
  await expect("로컬미리보기",[]);
  for(const role of ["anon","authenticated"]){
    await assert.rejects(db.transaction(async tx=>{
      await tx.exec("set local role "+role);
      await tx.query("select * from search_private.message_template_hits($1,'공통',5)",[team]);
    }),(e:{code?:string})=>e.code==="42501");
  }
});
