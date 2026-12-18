import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { SearchHit } from "./model";

const id=(n:number)=>"a5400000-0000-4000-8000-"+String(n).padStart(12,"0");
const workspace=id(1), remote=id(2), applicant=id(3), assignee=id(4), admin=id(5), outsider=id(6), superUser=id(7);
const own=id(10), assigned=id(11), foreign=id(12);
const migration=(name:string)=>readFile("supabase/migrations/"+name+".sql","utf8");

test("비품 검색은 원본 요청 상세의 인사·신청자 권한과 동일한 범위에서만 응답한다",async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema personnel_private; create schema search_private;
    create table public.workspaces(id uuid primary key);
    create table auth.users(id uuid primary key,email text,raw_app_meta_data jsonb default '{}',banned_until timestamptz);
    create table public.workspace_members(workspace_id uuid,user_id uuid,role text);
    create table personnel_private.employees(workspace_id uuid,user_id uuid,status text);
    grant usage on schema auth,search_private to service_role;
    grant select on public.workspace_members, auth.users to service_role;`);
  const personnel=await migration("20261124045732_delete_workspace_personnel");
  await db.exec(personnel.slice(0,personnel.indexOf("create or replace function public.personnel_directory")));
  await db.exec(await migration("20261025140632_supply_requests"));
  await db.exec(await migration("20261102063744_add_supply_request_purchase_url"));
  const owners=await migration("20261103083529_admin_notifications_and_supply_assignees");
  await db.exec(owners.slice(0,owners.indexOf("-- The notification bell")));
  const base=await migration("20261217192212_integrated_keyword_search");
  for (const name of ["plain","compact"]) {
    const definition=base.match(new RegExp("create function search_private\\."+name+"\\(value text\\)[\\s\\S]+?\\$\\$;"));
    assert.ok(definition);
    await db.exec(definition[0]);
  }
  const drafts=await migration("20261217223653_search_webinar_message_drafts");
  await db.exec(drafts.slice(0,drafts.indexOf("create view search_private.webinar_draft_search")));
  await db.exec(await migration("20261218000000_search_supply_requests"));
  await db.query("insert into workspaces values ($1),($2)",[workspace,remote]);
  for (const [actor,ws,role] of [[applicant,workspace,"user"],[assignee,workspace,"operator"],[admin,workspace,"admin"],[outsider,remote,"admin"],[superUser,workspace,"super_admin"]]) {
    await db.query("insert into auth.users(id,email) values ($1,$2)",[actor,"u"+actor+"@fixture.invalid"]);
    await db.query("insert into workspace_members values ($1,$2,$3)",[ws,actor,role]);
  }
  for (const [entry,ws,requester,owner,title,amount,date] of [
    [own,workspace,applicant,assignee,"표본조명",1000,"2026-12-01 17:30:00+00"],
    [assigned,workspace,assignee,applicant,"표본받침대",11000,"2026-12-04 00:00:00+00"],
    [foreign,remote,outsider,outsider,"표본조명",1000,"2026-12-01 17:30:00+00"],
  ]) {
    await db.query(`insert into supply_requests(id,workspace_id,requester_id,requester_name,assignee_id,assignee_name,item_name,price_krw,purpose,note,purchase_url,requested_at)
      values ($1,$2,$3,$4,$5,$6,$7,$8,'촬영준비용','교환확인메모 https://fixture.invalid/hidden-notice','https://fixture.invalid/private-shopping',$9)`,
      [entry,ws,requester,requester===applicant?"요청자표본":"별도요청표본",owner,owner===assignee?"지정담당표본":"부서담당표본",title,amount,date]);
  }
  await db.query("update supply_requests set approval_status='approved',reviewed_at=now(),purchased=true,purchased_at=now() where id=$1",[assigned]);
  const run=(query:string,actor:string|null=applicant,ws=workspace,superAdmin=false,limit=20)=>db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query<SearchHit>("select * from public.search_supply_requests($1,$2,$3,$4,$5)",[actor,ws,superAdmin,query,limit])).rows;
  });
  const expect=async(query:string,expected:string[],actor:string|null=applicant,ws=workspace,superAdmin=false)=>{
    const hits=await run(query,actor,ws,superAdmin);
    assert.deepEqual(hits.map(r=>r.source_id).sort(),expected.map(x=>"supply:"+x).sort(),query);
    for (const hit of hits) {
      assert.equal(hit.source_type,"supply");
      assert.equal(hit.url,"/hr/supplies/"+hit.source_id.slice("supply:".length));
      assert.doesNotMatch(JSON.stringify(hit),/교환확인메모|https?:|fixture\.invalid|private-shopping|hidden-notice/);
    }
  };
  for (const query of ["표본조명","요청자표본","지정담당표본","촬영준비용","교환확인메모","2026-12-02","1,000원"]) await expect(query,[own]);
  for (const query of ["private-shopping","hidden-notice","fixture.invalid","11,000원"]) await expect(query,[]);
  await expect("표본조명",[],assignee);
  await expect("표본받침대",[],applicant);
  await expect("표본받침대",[assigned],assignee);
  for (const actor of [admin,superUser]) await expect("촬영준비용",[own,assigned],actor);
  await expect("11,000원",[assigned],admin);
  await expect("구매완료",[assigned],admin);
  await expect("승인 대기 1,000원",[own],admin);
  await expect("촬영준비용",[own,assigned],applicant,workspace,true);
  await expect("촬영준비용",[],outsider,workspace,true);
  await expect("촬영준비용",[],null,workspace,true);
  await expect("촬영준비용",[foreign],outsider,remote);
  assert.equal((await run("촬영준비용",admin,workspace,false,1)).length,1);
  await db.query("insert into personnel_private.employees values ($1,$2,'resigned')",[workspace,admin]);
  await expect("촬영준비용",[],admin,workspace,true);
  await db.query("update personnel_private.employees set status='employed' where user_id=$1",[admin]);
  await db.query("insert into personnel_private.departed_accounts values ($1,$2)",[workspace,applicant]);
  await expect("표본조명",[],applicant);
  await db.query("delete from personnel_private.departed_accounts where user_id=$1",[applicant]);
  await db.query("update supply_requests set item_name='변경된장비',note='교체완료비고' where id=$1",[own]);
  await expect("표본조명",[]);
  await expect("교체완료비고",[own]);
  await db.query("update supply_requests set approval_status='rejected',reviewed_at=now() where id=$1",[own]);
  await expect("반려",[own]);
  await expect("승인대기",[]);
  await db.query("delete from supply_requests where id=$1",[own]);
  await expect("변경된장비",[]);
  for (const role of ["anon","authenticated"]) {
    await assert.rejects(db.transaction(async tx=>{
      await tx.exec("set local role "+role);
      await tx.query("select * from public.search_supply_requests($1,$2,true,'조명',20)",[applicant,workspace]);
    }),(e:{code?:string})=>e.code==="42501");
  }
});
