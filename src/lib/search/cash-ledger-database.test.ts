import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { SearchHit } from "./model";

const id = (n: number) => "cf10e000-0000-4000-8000-" + String(n).padStart(12,"0");
const team = id(1), otherTeam = id(2), user = id(3), otherUser = id(4);
const course = id(5), party = id(6), otherParty = id(7);
const expense = id(8), income = id(9), otherExpense = id(10);
const migration = (file: string) => readFile("supabase/migrations/"+file+".sql","utf8");

test("입출금 장부 검색은 세션의 장부 권한·표시 가능한 원본·정확한 금액을 사용한다", async t => {
  const db = new PGlite();
  t.after(()=>db.close());
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage; create schema search_private;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create table auth.users(id uuid primary key,email text,raw_app_meta_data jsonb default '{}',banned_until timestamptz);
    create table public.workspaces(id uuid primary key);
    create table public.workspace_members(workspace_id uuid,user_id uuid,role text);
    create table public.courses(id uuid primary key,workspace_id uuid,name text,instructor_name text,instructor_nickname text,cohort text);
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    grant usage on schema auth to authenticated;
    grant select on public.courses to authenticated;`);
  const calendar = await migration("20261008090358_shared_calendar");
  const accessEnd = calendar.indexOf("create table public.shared_calendar_meeting_types");
  assert.ok(accessEnd > 0);
  await db.exec(calendar.slice(0,accessEnd));
  await db.exec(await migration("20261015063730_cash_ledger"));
  const keywords = await migration("20261217192212_integrated_keyword_search");
  const plain = keywords.match(/create function search_private\.plain\(value text\)[\s\S]+?\$\$;/);
  assert.ok(plain);
  await db.exec(plain[0]);
  const drafts = await migration("20261217223653_search_webinar_message_drafts");
  const draftsEnd = drafts.indexOf("create view search_private.webinar_draft_search");
  assert.ok(draftsEnd > 0);
  await db.exec(drafts.slice(0,draftsEnd));
  await db.exec(await migration("20261217234000_search_cash_ledger"));
  await db.query("insert into workspaces values ($1),($2)",[team,otherTeam]);
  await db.query("insert into auth.users(id) values ($1),($2)",[user,otherUser]);
  await db.query("insert into workspace_members values ($1,$2,'operator'),($3,$4,'viewer')",[team,user,otherTeam,otherUser]);
  await db.query("insert into courses values ($1,$2,'합성수업기획','합성담당강사','별칭표본','2')",[course,team]);
  await db.query("insert into cash_ledger_settings(workspace_id,start_date,opening_balance) values ($1,'2026-12-01',0),($2,'2026-12-01',0)",[team,otherTeam]);
  await db.query(`insert into cash_ledger_parties(id,workspace_id,name,bank_name,account_number,account_holder,note)
    values ($1,$2,'실습거래처','비공개은행','876543219876','예금주전용','거래처비공개비고'),($3,$4,'타사거래처','','','','')`,[party,team,otherParty,otherTeam]);
  await db.query(`insert into cash_ledger_entries(id,workspace_id,kind,title,party_id,course_id,amount,entry_date,note)
    values ($1,$2,'expense','수업공간대여료',$3,$4,1000,'2026-12-07','원본비고검색 https://example.invalid/private-ledger-marker 계좌번호 555-777-989898'),
      ($5,$2,'income','수업참가비',$3,null,11000,'2026-12-08',''),
      ($6,$7,'expense','수업공간대여료',$8,null,1000,'2026-12-07','')`,[expense,team,party,course,income,otherExpense,otherTeam,otherParty]);
  await db.query(`insert into cash_ledger_attachments(workspace_id,entry_id,storage_path,original_name,mime_type,file_size)
    values ($1,$2,'private/storage-proof','비공개증빙첨부.pdf','application/pdf',10)`,[team,expense]);
  const find = (query: string, actor=user, ws=team, limit=20) => db.transaction(async tx=>{
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[actor]);
    await tx.exec("set local role authenticated");
    return (await tx.query<SearchHit>("select * from public.search_cash_ledger_entries($1,$2,$3)",[ws,query,limit])).rows;
  });
  const ids = async (query:string, expected:string[], actor=user, ws=team) => {
    const hits = await find(query,actor,ws);
    assert.deepEqual(hits.map(hit=>hit.source_id).sort(),expected.map(x=>"ledger:"+x).sort(),query);
    for (const hit of hits) {
      assert.equal(hit.source_type,"ledger");
      assert.equal(hit.url,"/services/cash-ledger?entry="+hit.source_id.slice("ledger:".length));
      assert.doesNotMatch(JSON.stringify(hit),/private-ledger-marker|example\.invalid|876543219876|555-777-989898|거래처비공개비고|비공개은행|예금주전용|storage-proof|비공개증빙첨부/);
    }
  };
  for (const query of ["공간대여료","원본비고검색","수업기획","합성담당강사","지출","2026-12-07","1,000원","2026.12.7 지출 1,000 원"]) await ids(query,[expense]);
  for (const query of ["수업참가비","입금","2026-12-08","11,000원"]) await ids(query,[income]);
  await ids("실습거래처",[expense,income]);
  assert.equal((await find("실습거래처",user,team,1)).length,1);
  for (const query of ["private-ledger-marker","example.invalid","876543219876","555-777-989898","거래처비공개비고","비공개은행","예금주전용","storage-proof","비공개증빙첨부"]) await ids(query,[]);
  await ids("수업공간대여료",[],otherUser,team);
  await ids("수업공간대여료",[otherExpense],otherUser,otherTeam);
  await ids("수업공간대여료",[],user,otherTeam);
  await db.query("update auth.users set raw_app_meta_data=$1 where id=$2",[{account_disabled:true},user]);
  await ids("수업공간대여료",[]);
  await db.query("update auth.users set raw_app_meta_data='{}',banned_until=now()+interval '1 day' where id=$1",[user]);
  await ids("수업공간대여료",[]);
  await db.query("update auth.users set banned_until=null where id=$1",[user]);
  await db.exec("create policy fixture_hide_expenses on cash_ledger_entries as restrictive for select to authenticated using (kind='income')");
  await ids("실습거래처",[income]);
  await db.exec("drop policy fixture_hide_expenses on cash_ledger_entries");
  await db.query("update cash_ledger_entries set title='새기록검색', note='변경비고' where id=$1",[expense]);
  await ids("수업공간대여료",[]);
  await ids("원본비고검색",[]);
  await ids("변경비고",[expense]);
  await db.query("delete from cash_ledger_entries where id=$1",[expense]);
  await ids("새기록검색",[]);
  for (const role of ["anon","service_role"]) {
    await assert.rejects(db.transaction(async tx=>{
      await tx.exec("set local role "+role);
      await tx.query("select * from public.search_cash_ledger_entries($1,'입금',20)",[team]);
    }), (error:{code?:string})=>error.code==="42501");
  }
});
