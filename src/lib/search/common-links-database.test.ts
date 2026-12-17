import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { withCommonLinkAnchors } from "../admin/common-link-anchors";

const id=(n:number)=>"90000001-0000-4000-8000-"+String(n).padStart(12,"0");
const ws=id(1),user=id(2),other=id(3),object=id(4);
type Entry={title:string;anchor:string};
type Reply={status:number;common_link_revision?:string;common_link_entries?:Entry[]};

test("공통 링크 목록은 권한·현재 파일 버전·저장 허용 필드에 따라 반환된다",async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  // The real dashboard entry point still enforces membership and request limits.
  // Independent search sources have no matching records in this fixture.
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
    create schema search_private;create schema storage;
    grant usage on schema search_private,storage to service_role;
    create table public.workspaces(id uuid primary key,is_primary boolean);
    create table public.workspace_members(user_id uuid,workspace_id uuid,role text);
    create table public.courses(id uuid,workspace_id uuid,name text,instructor_name text,instructor_nickname text,cohort text,free_webinar_at timestamptz);
    create table storage.objects(id uuid,bucket_id text,name text,updated_at timestamptz);
    create table public.fixture_limits(allowed boolean);
    insert into public.fixture_limits values(true);
    grant select on all tables in schema public,storage to service_role;
    create function public.consume_dashboard_search_request(actor uuid) returns boolean language sql stable as $$ select allowed from public.fixture_limits $$;
    create function search_private.compact(q text) returns text language sql immutable as $$ select lower(q) $$;
    create function search_private.course_link_fields(c public.courses) returns table(col text,label text,anchor text,registered boolean)
      language sql stable as $$ select null::text,null::text,null::text,false where false $$;`);
  for (const name of ["public.search_dashboard_keywords(uuid,uuid,text,text[],int)","search_private.operational_hits(uuid,text,text[],int)","search_private.daily_ad_hits(uuid,text,int)"]) {
    await db.exec(`create function ${name} returns table(source_type text,source_id text,title text,snippet text,url text,score int)
      language sql stable as $$ select null::text,null::text,null::text,null::text,null::text,0 where false $$;`);
  }
  await db.query("insert into workspaces values ($1,true)",[ws]);
  await db.query("insert into workspace_members values ($1,$2,'viewer')",[user,ws]);
  const previous=await readFile("supabase/migrations/20261217224414_search_daily_ad_performance.sql","utf8");
  const start=previous.indexOf("create or replace function public.run_dashboard_search(");
  assert.ok(start>=0);
  await db.exec(previous.slice(start));
  await db.exec(await readFile("supabase/migrations/20261217225428_search_common_link_catalog.sql","utf8"));
  const run=(types:string[]|null=["link"],actor=user,q="공통링크")=>db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query<{reply:Reply}>("select public.run_dashboard_search($1,$2,$3,$4,20,'[]') reply",[actor,ws,q,types])).rows[0].reply;
  });
  const write=(revision:string,entries:unknown)=>db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query<{ok:boolean}>("select public.save_search_common_link_catalog($1,$2::jsonb) ok",[revision,JSON.stringify(entries)])).rows[0].ok;
  });
  const link={label:"공통자료실",url:"https://example.invalid/private-common-destination"};
  const entries=(await withCommonLinkAnchors([link,link])).map(row=>({title:row.label,anchor:row.anchor}));
  assert.equal((await run()).common_link_revision,"default");
  await db.query("insert into storage.objects values ($1,'admin-settings','common-links.json','2026-12-01 01:00:00+00')",[object]);
  const uncached=await run();
  assert.equal(uncached.status,200);
  const first=uncached.common_link_revision;
  assert.ok(first && first!=="default");
  assert.equal(uncached.common_link_entries,undefined);
  assert.equal(await write(first,entries),true);
  for (const types of [null,["link"],["link","course"]]) {
    const cached=await run(types);
    assert.equal(cached.common_link_revision,first);
    assert.deepEqual(cached.common_link_entries,entries);
    assert.doesNotMatch(JSON.stringify(cached),/private-common-destination|example\.invalid|https?:\/\//);
  }
  for (const query of [run(["course"]),run([]),run(["link"],user,""),run(["link"],other)]) {
    const response=await query;
    assert.ok(!("common_link_entries" in response) && !("common_link_revision" in response));
  }
  await db.exec("update fixture_limits set allowed=false");
  assert.deepEqual(await run(),{status:429});
  await db.exec("update fixture_limits set allowed=true");
  for (const role of ["anon","authenticated"]) {
    await assert.rejects(db.transaction(async tx=>{
      await tx.exec("set local role "+role);
      await tx.query("select public.save_search_common_link_catalog($1,'[]')",[first]);
    }), (err:{code?:string})=>err.code==="42501");
  }
  for (const bad of [[{...entries[0],url:link.url}],[{title:"만료",anchor:link.url}],[{title:link.url,anchor:entries[0].anchor}]]) {
    assert.equal(await write(first,bad).catch(()=>false),false);
    assert.deepEqual((await run()).common_link_entries,entries);
  }
  await db.query("update storage.objects set updated_at=updated_at+interval '1 second' where id=$1",[object]);
  const replaced=await run();
  assert.equal(replaced.common_link_entries,undefined);
  const second=replaced.common_link_revision;
  assert.ok(second && second!==first);
  assert.equal(await write(first,entries),false);
  assert.equal(await write(second,[]),true);
  assert.deepEqual((await run()).common_link_entries,[]);
  await db.query("delete from storage.objects where id=$1",[object]);
  const deleted=await run();
  assert.equal(deleted.common_link_revision,"default");
  assert.equal(deleted.common_link_entries,undefined);
  assert.equal(await write(second,entries),false);
});
