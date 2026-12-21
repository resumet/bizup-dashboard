import {PGlite} from "@electric-sql/pglite";
import {readFile,readdir} from "node:fs/promises";
import assert from "node:assert/strict";
import test from "node:test";

test("예열 게시 버전, 예약·종료, 멱등 처리, 익명 계정 연결 및 접근 제한",async()=>{
  const db=new PGlite();
  try{
    await db.exec("create role service_role bypassrls;create role anon;create role authenticated;create table courses(id uuid primary key);create table workspaces(id uuid primary key);create schema editor_images_internal;create function editor_images_internal.sync_refs() returns trigger language plpgsql as $$ begin return null;end $$;");
    const file=(await readdir("supabase/migrations")).find(f=>f.endsWith("_warmup_campaigns.sql"));
    assert.ok(file);
    await db.exec(await readFile("supabase/migrations/"+file,"utf8"));
    const c=crypto.randomUUID(),visitor=crypto.randomUUID(),click=crypto.randomUUID();
    await db.query("insert into courses values($1)",[c]);await db.query("insert into workspaces values($1)",[c]);
    await db.exec("set role service_role");
    await db.query("insert into warmup_campaigns (id,course_id,workspace_id,slug,created_by,draft) values($1,$1,$1,'choco-3',$1,'{}')",[c]);
    const record=async(name:string,profile:string|null=null,version=1)=> (await db.query<{v:string}>(
      "select warmup_record($1,$2,$3,'rate',$4,$5) v",[c,version,visitor,JSON.stringify({name,id:name==="campaign_enter"?click:crypto.randomUUID(),source:"kakao_d7"}),profile])).rows[0].v;
    assert.equal(await record("campaign_enter",null,0),"stale");
    await db.exec("update warmup_campaigns set published=draft,version=1,published_at=now(),published_by=created_by,status='scheduled',scheduled_at=now()+interval '1 day'");
    assert.equal(await record("campaign_enter"),"stale");
    await db.exec("update warmup_campaigns set draft='[1]',scheduled_at=now()-interval '1 day'");
    assert.deepEqual((await db.query("select snapshot from warmup_versions")).rows,[{snapshot:{}}]);
    assert.equal(await record("mission_complete"),"missing");
    assert.equal(await record("campaign_enter"),"ok");
    assert.equal(await record("campaign_enter"),"ok");
    assert.equal((await db.query("select * from warmup_events")).rows.length,1);
    assert.equal(await record("page_view"),"ok");
    assert.deepEqual((await db.query("select jsonb_array_length(history) as total from warmup_activity")).rows,[{total:1}]);
    assert.equal(await record("login_complete",'{"id":"1"}'),"ok");
    assert.equal(await record("login_complete",'{"id":"2"}'),"conflict");
    assert.equal(await record("mission_complete",null,2),"stale");
    await db.exec("update warmup_limits set hits=90");
    assert.equal(await record("mission_complete"),"limited");
    await db.exec("update warmup_campaigns set status='archived'");
    assert.equal(await record("campaign_enter"),"stale");
    for(const role of ["anon","authenticated"]){
      await db.exec("reset role; set role "+role);
      for(const table of ["warmup_visitors","warmup_activity","warmup_campaigns","warmup_events","warmup_versions","warmup_limits"])
        await assert.rejects(db.query("select * from "+table),/permission denied/);
      await assert.rejects(record("campaign_enter"),/permission denied/);
    }
  }finally{await db.close();}
});
