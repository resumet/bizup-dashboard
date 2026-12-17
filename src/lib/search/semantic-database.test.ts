import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";

const uuid = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const team = uuid(1), otherTeam = uuid(2), user = uuid(3), otherUser = uuid(4);
const course = uuid(10), note = uuid(11), event = uuid(12), otherCourse = uuid(13);
const model = "fixture-model";
type Match = { source_type: string; source_id: string; title: string; snippet: string; url: string; similarity: number };

test("pgvector 의미 검색의 원본 생명주기, 코사인 순위와 열람 권한", async t => {
  const db = new PGlite({ extensions: { vector } });
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema extensions; create schema search_private; grant usage on schema search_private,extensions to service_role;
    create table public.workspaces (id uuid primary key);
    create table public.workspace_members (workspace_id uuid, user_id uuid, role text);
    create table public.courses (id uuid primary key, workspace_id uuid, name text, instructor_name text,
      instructor_nickname text, cohort text, course_differentiation text);
    create table public.workspace_notes (id uuid primary key,workspace_id uuid,summary text,search_text text,author_name text);
    create table public.shared_calendar_events (id uuid primary key,workspace_id uuid,title text,event_date date,notes text);
    grant select on all tables in schema public to service_role;
  `);
  await db.query("insert into workspaces values ($1),($2)",[team,otherTeam]);
  await db.query("insert into workspace_members values ($1,$2,'viewer'),($3,$4,'operator')",[team,user,otherTeam,otherUser]);
  await db.query("insert into courses values ($1,$2,'기존 강의','합성강사','','1','운영 방법')",[course,team]);
  await db.exec(await readFile("supabase/migrations/20261217201153_search_semantic_vectors.sql","utf8"));
  await db.query("insert into courses values ($1,$2,'타사 강의','다른강사','','1','별도 자료')",[otherCourse,otherTeam]);
  await db.query("insert into workspace_notes values ($1,$2,'새 업무 노트','회의 기록','작성표본')",[note,team]);
  await db.query("insert into shared_calendar_events values ($1,$2,'예정된 미팅','2026-12-15','회의 안건')",[event,team]);

  async function generation(kind: string, id: string) {
    return (await db.query<{generation:string}>(
      "select generation from search_private.semantic_sources where kind=$1 and source_id=$2",[kind,id])).rows[0]?.generation;
  }
  async function save(gen: string, vectors: number[][], selectedModel = model, dimensions = 3) {
    return db.transaction(async tx => {
      await tx.exec("set local role service_role");
      const {rows} = await tx.query<{saved:boolean}>("select public.save_search_vectors($1,$2,$3,$4::jsonb) saved",[gen,selectedModel,dimensions,JSON.stringify(vectors)]);
      return rows[0].saved;
    });
  }
  async function match(options: {actor?:string; workspace?:string; model?:string; v?:number[]; types?:string[]; limit?:number; min?:number} = {}) {
    const v = options.v ?? [1,0,0];
    return db.transaction(async tx => {
      await tx.exec("set local role service_role");
      return (await tx.query<Match>("select * from public.match_search($1,$2,$3,$4,$5::extensions.vector,$6,$7,$8)",
        [options.actor ?? user, options.workspace ?? team, options.model ?? model, v.length, JSON.stringify(v),
          options.types ?? null, options.limit ?? 20, options.min ?? 0.1])).rows;
    });
  }
  const courseGen = await generation("course",course);
  const noteGen = await generation("note",note);
  const eventGen = await generation("event",event);
  const otherGen = await generation("course",otherCourse);
  assert.ok(courseGen && noteGen && eventGen && otherGen);
  async function ready(actor = user, workspace = team, selectedModel = model, dimensions = 3, types: string[] | null = null) {
    return db.transaction(async tx => {
      await tx.exec("set local role service_role");
      return (await tx.query<{ready:boolean}>("select public.search_vectors_ready($1,$2,$3,$4,$5) ready",
        [actor,workspace,selectedModel,dimensions,types])).rows[0].ready;
    });
  }
  assert.equal(await ready(),false);
  assert.deepEqual(await match(),[]);
  assert.equal(await save(courseGen,[[3,0,0],[3,1,0]]),true);
  assert.equal(await save(noteGen,[[3,4,0]]),true);
  assert.equal(await save(eventGen,[[4,3,0]]),true);
  assert.equal(await save(otherGen,[[7,0,0]]),true);
  assert.equal(await ready(user,team,model,3,["course"]),true);
  assert.equal(await ready(otherUser,team),false);
  assert.equal(await ready(user,otherTeam),false);
  assert.equal(await ready(user,team,"missing-model"),false);
  assert.equal(await ready(user,team,model,4),false);
  assert.equal(await ready(user,team,model,3,["student"]),false);
  const ranked = await match();
  assert.deepEqual(ranked.map(hit => hit.title), ["기존 강의","예정된 미팅","새 업무 노트"]);
  for (const [i,expected] of [1,0.8,0.6].entries()) assert.ok(Math.abs(ranked[i].similarity-expected)<0.00001);
  assert.deepEqual(ranked.map(hit => [hit.source_id,hit.url]), [
    [course,"/services/course-operations/"+course], [event,"/calendar?date=2026-12-15"], ["note:"+note+":0","/services/tools/notes/"+note],
  ]);
  assert.deepEqual((await match({limit:1})).map(hit=>hit.title),["기존 강의"]);
  assert.deepEqual((await match({min:0.7})).map(hit=>hit.title),["기존 강의","예정된 미팅"]);
  for (const [type,title] of [["course","기존 강의"],["document","새 업무 노트"],["schedule","예정된 미팅"]]) {
    assert.deepEqual((await match({types:[type]})).map(hit=>hit.title),[title]);
  }
  assert.deepEqual(await match({types:["student"]}),[]);
  assert.deepEqual(await match({model:"unused-fixture-model"}),[]);
  assert.deepEqual(await match({v:[1,0,0,0]}),[]);
  assert.equal(await save(noteGen,[[1,0,0]],"second-model"),true);
  assert.deepEqual((await match({model:"second-model"})).map(hit=>hit.title),["새 업무 노트"]);
  assert.equal(await save(eventGen,[[1,0,0,0]],model,4),true);
  assert.deepEqual((await match({v:[1,0,0,0]})).map(hit=>hit.title),["예정된 미팅"]);
  await assert.rejects(save(courseGen,[[1,0,0],[0,0,0]]));
  await assert.rejects(save(courseGen,[[1,0,0,0]]));
  assert.deepEqual(await match(),ranked);
  assert.deepEqual(await match({actor:otherUser}),[]);
  assert.deepEqual(await match({workspace:otherTeam}),[]);
  assert.deepEqual((await match({actor:otherUser,workspace:otherTeam})).map(hit=>hit.title),["타사 강의"]);
  await db.query("delete from workspace_members where user_id=$1",[user]);
  assert.deepEqual(await match(),[]);
  await db.query("insert into workspace_members values ($1,$2,'unrecognized')",[team,user]);
  assert.deepEqual(await match(),[]);
  await db.query("delete from workspace_members where user_id=$1",[user]);
  await db.query("insert into workspace_members values ($1,$2,'operator')",[team,user]);
  await db.query("update workspace_notes set summary='수정 노트',search_text='새 문구' where id=$1",[note]);
  const updated = await generation("note",note);
  assert.ok(updated && updated !== noteGen);
  assert.deepEqual(await match({types:["document"]}),[]);
  assert.deepEqual(await match({model:"second-model"}),[]);
  assert.equal(await save(noteGen,[[1,0,0]]),false);
  assert.equal(await save(updated,[[1,0,0]]),true);
  assert.deepEqual((await match({types:["document"]})).map(hit=>hit.title),["수정 노트"]);
  await db.query("delete from workspace_notes where id=$1",[note]);
  assert.equal(await generation("note",note),undefined);
  assert.equal(await save(updated,[[1,0,0]]),false);
  assert.deepEqual(await match({types:["document"]}),[]);
  await t.test("색인 작업 선점·실패 대기·만료 재시도와 모델 교체",async () => {
    const queueModel = "queue-fixture";
    const claim = (selectedModel = queueModel) => db.transaction(async tx => {
      await tx.exec("set local role service_role");
      return (await tx.query<{generation:string; token:string; body:string; identifiers:string[]}>(
        "select * from public.claim_search_source($1,$2,3)",[otherTeam,selectedModel])).rows;
    });
    const defer = (token:string) => db.transaction(async tx => {
      await tx.exec("set local role service_role");
      await tx.query("select public.defer_search_source($1)",[token]);
    });
    const secondsLeft = async (token:string) => Number((await db.query<{seconds:string}>(
      "select extract(epoch from available_at-now()) seconds from search_private.semantic_leases where token=$1",[token])).rows[0].seconds);
    const [first] = await claim();
    assert.equal(first.generation,otherGen);
    assert.ok(first.body.includes("타사 강의"));
    assert.ok(first.identifiers.includes("다른강사"));
    assert.deepEqual(await claim(),[]);
    await defer(first.token);
    const firstDelay = await secondsLeft(first.token);
    assert.ok(firstDelay > 0);
    assert.deepEqual(await claim(),[]);
    await db.query("update search_private.semantic_leases set available_at=now()-interval '1 second' where token=$1",[first.token]);
    const [second] = await claim();
    assert.equal(second.generation,first.generation);
    assert.notEqual(second.token,first.token);
    await defer(second.token);
    assert.ok(await secondsLeft(second.token) > firstDelay);
    assert.equal(await save(otherGen,[[1,0,0]],queueModel),true);
    await db.query("update search_private.semantic_leases set available_at=now()-interval '1 second' where token=$1",[second.token]);
    assert.deepEqual(await claim(),[]);
    const [replacement] = await claim("queue-fixture-v2");
    assert.equal(replacement.generation,otherGen);
    assert.notEqual(replacement.token,second.token);
  });
  for (const role of ["anon","authenticated"]) {
    for (const sql of [
      "select * from search_private.semantic_sources",
      "select public.save_search_vectors(null,'fixture-model',3,'[]')",
      "select * from public.match_search(null,null,'fixture-model',3,null,null,1,0.1)",
      "select * from public.claim_search_source(null,'fixture-model',3)",
      "select public.defer_search_source(null)",
      "select public.search_vectors_ready(null,null,'fixture-model',3,null)",
    ]) {
      await assert.rejects(db.transaction(async tx => { await tx.exec("set local role " + role); await tx.query(sql); }),
        (error: {code?:string}) => error.code==="42501");
    }
  }
});
