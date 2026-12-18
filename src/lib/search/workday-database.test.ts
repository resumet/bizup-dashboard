import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { SearchHit } from "./model";

const id=(n:number)=>"b4500000-0000-4000-8000-"+String(n).padStart(12,"0");
const ws=id(1), remote=id(2), caller=id(3), employee=id(4), resigned=id(5), disabled=id(6), unconfirmed=id(7), outsider=id(8);
const superEmail="synthetic-admin@example.invalid";
const migration=(name:string)=>readFile("supabase/migrations/"+name+".sql","utf8");
const secrets="010-0000-1234 mail@fixture.invalid https://fixture.invalid/privatework 비밀번호: passfixture";
type Board={today:string;people:{id:string;name:string}[];tasks:{id:string}[];reports:{user_id:string;content:string}[]};

test("오늘 업무 검색과 원본 보드가 동일한 서울 일자·직원 자격·업무 범위를 적용한다",async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
    create schema auth;create schema search_private;create schema personnel_private;
    create table public.workspaces(id uuid primary key);
    create table public.workspace_members(workspace_id uuid,user_id uuid,role text);
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,banned_until timestamptz,created_at timestamptz default now(),raw_user_meta_data jsonb default '{}',raw_app_meta_data jsonb default '{}');
    create table personnel_private.employees(workspace_id uuid,user_id uuid,name text,status text);
    create table public.work_tasks(id uuid primary key,workspace_id uuid,title text,description text,planned_date date,status text,task_kind text,
      creator_id uuid,assignee_id uuid,completed_at timestamptz,created_at timestamptz default now(),updated_at timestamptz default now());
    create table public.work_daily_reports(workspace_id uuid,user_id uuid,work_date date,content text,created_at timestamptz default now(),updated_at timestamptz default now());
    grant usage on schema auth,search_private to service_role;
    grant select on public.work_tasks,public.work_daily_reports,public.workspace_members,public.workspaces to service_role;`);
  const personnel=await migration("20261124045732_delete_workspace_personnel");
  await db.exec(personnel.slice(0,personnel.indexOf("create function personnel_private.delete_employee")));
  const base=await migration("20261217192212_integrated_keyword_search");
  for (const name of ["plain","compact"]) {
    const definition=base.match(new RegExp("create function search_private\\."+name+"\\(value text\\)[\\s\\S]+?\\$\\$;"));
    assert.ok(definition);
    await db.exec(definition[0]);
  }
  const drafts=await migration("20261217223653_search_webinar_message_drafts");
  await db.exec(drafts.slice(0,drafts.indexOf("create view search_private.webinar_draft_search")));
  await db.exec(await migration("20261218001000_search_workday"));
  await db.query("insert into workspaces values ($1),($2)",[ws,remote]);
  for (const [person,workspace,label] of [[caller,ws,"조회표본"],[employee,ws,"담당표본"],[resigned,ws,"퇴직표본"],[disabled,ws,"정지표본"],
    [unconfirmed,ws,"미인증표본"],[outsider,remote,"다른공간표본"]]) {
    await db.query("insert into workspace_members values ($1,$2,'user')",[workspace,person]);
    await db.query(`insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
      values ($1,$2,case when $3 then null else now() end,$4,$5)`,[person,person+"@fixture.invalid",person===unconfirmed,{account_disabled:person===disabled},{display_name:label}]);
    await db.query("insert into personnel_private.employees values ($1,$2,$3,$4)",[workspace,person,label,person===resigned?"retired":"employed"]);
  }
  const today=(await db.query<{today:string}>("select ((now() at time zone 'Asia/Seoul')::date)::text as today")).rows[0].today;
  async function add(n:number,who:string,days:number,status:string,completionDay:number|null,kind="daily",workspace=ws) {
    await db.query(`insert into work_tasks(id,workspace_id,title,description,planned_date,status,task_kind,creator_id,assignee_id,completed_at)
      values ($1,$2,$3,$4,$5::date+$6::int,$7,$8,$9,$9,case when $10::int is null then null else (($5::date+$10::int)+time '00:03') at time zone 'Asia/Seoul' end)`,
    [id(n),workspace,"일정표본항목"+n,"설명표본 "+secrets,today,days,status,kind,who,completionDay]);
  }
  await add(10,employee,-1,"open",null);
  await add(11,employee,0,"open",null);
  await add(12,employee,-2,"done",0);
  await add(13,employee,1,"open",null);
  await add(14,employee,0,"cancelled",null);
  await add(15,employee,-2,"done",-1);
  await add(16,employee,0,"open",null,"personal");
  await add(17,resigned,0,"open",null);
  await add(18,disabled,0,"open",null);
  await add(19,unconfirmed,0,"open",null);
  await add(20,outsider,0,"open",null,"daily",remote);
  for (const [workspace,person,delta,content] of [[ws,employee,0,"보고전용단어 "+secrets],[ws,employee,-1,"전날보고표본"],
    [ws,caller,0,"  "],[ws,resigned,0,"퇴직보고표본"],[ws,disabled,0,"정지보고표본"],[ws,unconfirmed,0,"미인증보고표본"],[remote,outsider,0,"타사보고표본"]]) {
    await db.query("insert into work_daily_reports(workspace_id,user_id,work_date,content) values ($1,$2,$3::date+$4::int,$5)",[workspace,person,today,delta,content]);
  }
  const run=(q:string,actor:string|null=caller,workspace=ws)=>db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query<SearchHit>("select * from public.search_workday_records($1,$2,$3,$4,50)",[actor,workspace,superEmail,q])).rows;
  });
  const board=(actor=caller,workspace=ws)=>db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query<{value:Board}>("select public.read_workday_board($1,$2,$3) value",[actor,workspace,superEmail])).rows[0].value;
  });
  const snapshot=await board();
  assert.equal(snapshot.today,today);
  assert.deepEqual(snapshot.people.map(p=>p.id).sort(),[caller,employee].sort());
  assert.deepEqual(snapshot.tasks.map(task=>task.id).sort(),[10,11,12].map(id));
  assert.deepEqual(snapshot.reports.filter(report=>report.content.trim()).map(report=>report.user_id),[employee]);
  const taskUrl=(n:number)=>"/hr?task="+id(n)+"#work-task-"+id(n);
  const reportUrl="/hr?report="+employee+"&date="+today+"#work-report-"+employee;
  const urls=async(q:string,actor:string|null=caller,workspace=ws)=>{
    const hits=await run(q,actor,workspace);
    for (const hit of hits) {
      assert.equal(hit.source_type,"workday");
      assert.doesNotMatch(JSON.stringify(hit),/010-?0000-?1234|fixture\.invalid|privatework|passfixture/);
    }
    return hits.map(hit=>hit.url).sort();
  };
  assert.deepEqual(await urls("일정표본항목"),[10,11,12].map(taskUrl).sort());
  assert.deepEqual(await urls("설명표본"),[10,11,12].map(taskUrl).sort());
  assert.deepEqual(await urls("보고전용단어"),[reportUrl]);
  assert.deepEqual(await urls("담당표본"),[...([10,11,12].map(taskUrl)),reportUrl].sort());
  assert.ok((await urls(today)).includes(reportUrl));
  assert.deepEqual(await urls("완료"),[taskUrl(12)]);
  for (const q of ["전날보고표본","퇴직보고표본","정지보고표본","미인증보고표본","타사보고표본","privatework","passfixture","mail@fixture.invalid","010-0000-1234"]) assert.deepEqual(await urls(q),[],q);
  for (const invalid of [resigned,disabled,outsider,null]) assert.deepEqual(await urls("일정표본항목",invalid),[]);
  // Email confirmation controls whose records appear on the board. A signed-in,
  // active employee retains the same reading rights as the original HR screen.
  assert.deepEqual(await urls("일정표본항목",unconfirmed),[10,11,12].map(taskUrl).sort());
  assert.deepEqual(await urls("일정표본항목",outsider,remote),[taskUrl(20)]);
  await db.query("update work_tasks set status='cancelled' where id=$1",[id(11)]);
  assert.ok(!(await urls("일정표본항목")).includes(taskUrl(11)));
  await db.query("delete from work_daily_reports where user_id=$1",[employee]);
  assert.deepEqual(await urls("보고전용단어"),[]);
  for (const role of ["anon","authenticated"]) for (const sql of [
    "select public.read_workday_board($1,$2,$3)", "select * from public.search_workday_records($1,$2,$3,'설명',2)",
  ]) await assert.rejects(db.transaction(async tx=>{
    await tx.exec("set local role "+role);
    await tx.query(sql,[caller,ws,superEmail]);
  }),(e:{code?:string})=>e.code==="42501");
});
