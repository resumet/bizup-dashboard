import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { prepareSourceChunks } from "./document-input";
import { jobFields, privateProfileMarkers, profileAnswers } from "./instructor-intake.test-fixture";
import { testSemanticReconciliation } from "./semantic-reconcile.test-fixture";
import { testUnchangedGenerations } from "./unchanged-generations.test-fixture";
import { testSemanticCourseLinks } from "./semantic-course-links.test-fixture";
import { testCurriculumVectors } from "./curriculum-search.test-fixture";
import { testStudentContexts } from "./student-context.test-fixture";
import { testSemanticWorkerLookup } from "./semantic-worker-lookup.test-fixture";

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
    create table public.workspace_guide_pages(id uuid primary key,workspace_id uuid,title text,editor_mode text,content jsonb,html_source text,created_by_name text,updated_by_name text);
    create table public.course_documents(id uuid primary key,workspace_id uuid,course_id uuid,title text,content jsonb,deleted_at timestamptz,instructor_name text);
    create table public.instructor_intakes(id uuid primary key, workspace_id uuid, course_id uuid, title text, answers jsonb,
      updated_at timestamptz, photo_paths text[], access_token text, share_enabled boolean default false);
    create table public.guide_readers(workspace_id uuid,user_id uuid);
    create function public.personnel_access(ws uuid, actor uuid) returns boolean language sql stable as $$
      select exists(select from public.guide_readers where workspace_id=ws and user_id=actor)
    $$;
    grant select on all tables in schema public to service_role;
  `);
  await db.query("insert into workspaces values ($1),($2)",[team,otherTeam]);
  await db.query("insert into workspace_members values ($1,$2,'viewer'),($3,$4,'operator')",[team,user,otherTeam,otherUser]);
  await db.query("insert into courses values ($1,$2,'기존 강의','합성강사','','1','운영 방법')",[course,team]);
  await db.exec(await readFile("supabase/migrations/20261217201153_search_semantic_vectors.sql","utf8"));
  const docTeam = uuid(20), docUser = uuid(21), guideId = uuid(22), docId = uuid(23), docCourse = uuid(24);
  await db.query("insert into workspaces values ($1)",[docTeam]);
  await db.query("insert into workspace_members values ($1,$2,'viewer')",[docTeam,docUser]);
  await db.query("insert into guide_readers values ($1,$2)",[docTeam,docUser]);
  await db.query("insert into courses values ($1,$2,'문서 강의','합성강사','','1','합성 수업')",[docCourse,docTeam]);
  await db.query("insert into workspace_guide_pages values ($1,$2,'안내 제목','html',null,'<p>안내 본문</p>','작성표본','수정표본')",[guideId,docTeam]);
  await db.query("insert into course_documents values ($1,$2,$3,'문서 제목',$4,null,'합성강사')",[docId,docTeam,docCourse,
    JSON.stringify({type:"doc",content:[
      {type:"paragraph",content:[
        {type:"text",text:"강의문서 본문 "},
        {type:"text",text:"synthetic-mail",marks:[{type:"bold"}]},
        {type:"text",text:"@example.invalid",marks:[{type:"italic"}]},
      ]},
      {type:"linkPreview",attrs:{title:"자료 카드 제목",description:"자료 카드 설명",href:"https://card.example.invalid/private",image:"card-image-secret"}},
      {type:"buttonLink",attrs:{label:"자료 열기",href:"https://button.example.invalid/private"}},
      {type:"image",attrs:{src:"https://image.example.invalid/private",title:"image-attribute-secret"}},
    ]})]);
  await db.exec(await readFile("supabase/migrations/20261217203629_search_semantic_documents.sql","utf8"));
  const profileTeam = uuid(40), profileUser = uuid(41), profileId = uuid(42);
  const candidate = profileAnswers.availableStudentCandidates[0];
  const maskNames = [profileAnswers.realName,profileAnswers.nickname,candidate.name,candidate.nickname];
  const answers = {...profileAnswers,fieldStrengths:[jobFields.fieldStrengths,...maskNames].join(" ")};
  await db.query("insert into workspaces values ($1)",[profileTeam]);
  await db.query("insert into workspace_members values ($1,$2,'viewer')",[profileTeam,profileUser]);
  await db.query("insert into instructor_intakes(id,workspace_id,title,answers,photo_paths,access_token,share_enabled) values ($1,$2,$3,$4,$5,$6,false)",
    [profileId,profileTeam,"프로필 합성 표제",answers,["private-photo-fixture"],"private-token-fixture"]);
  await db.exec(await readFile("supabase/migrations/20261217214245_search_instructor_intakes.sql","utf8"));
  await db.exec(await readFile("supabase/migrations/20261217214254_search_instructor_profile_vectors.sql","utf8"));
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
  await t.test("일일 의미 색인 대조가 누락·고아·변경 원본과 손상된 모델만 복구한다",
    ()=>testSemanticReconciliation(db,save));
  await t.test("원본의 표시 내용이 같으면 모델별 벡터와 진행 중인 작업을 보존한다",
    ()=>testUnchangedGenerations(db,save));
  assert.equal(await ready(),false);
  await t.test("공유하지 않은 강사 정보도 작업공간 강사 검색에서 찾고 워커는 업무 항목만 전송한다",async()=>{
    const selectedModel = "intake-fixture";
    const scope = {actor:profileUser,workspace:profileTeam,model:selectedModel};
    type Claim = {generation:string;token:string;body:string;identifiers:string[];format:"text"|"html";title:string};
    async function claim(v2:boolean) {
      const rpc = v2 ? "public.claim_search_source_v2" : "public.claim_search_source";
      return db.transaction(async tx=>{
        await tx.exec("set local role service_role");
        return (await tx.query<Claim>(`select * from ${rpc}($1,$2,3)`,[profileTeam,selectedModel])).rows;
      });
    }
    const gen = await generation("intake",profileId);
    assert.ok(gen);
    assert.deepEqual(await claim(false),[]);
    const [first] = await claim(true);
    assert.equal(first.generation,gen);
    assert.ok(first.token);
    assert.equal(first.format,"text");
    assert.equal(first.title,"");
    for (const marker of Object.values(jobFields)) assert.ok(first.body.includes(marker));
    assert.deepEqual([...new Set(first.identifiers)].sort(),[...maskNames].sort());
    assert.doesNotMatch(first.body,privateProfileMarkers);
    const sanitized = prepareSourceChunks(first).join(" ");
    for (const name of maskNames) assert.ok(!sanitized.includes(name));
    for (const marker of Object.values(jobFields)) assert.ok(sanitized.includes(marker));
    assert.doesNotMatch(sanitized,privateProfileMarkers);
    assert.equal(await save(gen,[[1,0,0]],selectedModel),true);
    const [hit] = await match({...scope,types:["teacher"]});
    assert.deepEqual([hit.source_type,hit.source_id,hit.url,hit.title],
      ["teacher","intake:"+profileId,"/services/instructor-intakes/"+profileId,"프로필 합성 표제"]);
    assert.doesNotMatch(JSON.stringify(hit),privateProfileMarkers);
    assert.deepEqual(await match(scope),[hit]);
    assert.deepEqual(await match({...scope,types:["document"]}),[]);
    assert.deepEqual(await match({...scope,actor:otherUser}),[]);
    assert.deepEqual(await match({...scope,actor:otherUser,workspace:otherTeam}),[]);
    assert.equal(await ready(profileUser,profileTeam,selectedModel,3,["teacher"]),true);
    assert.equal(await ready(profileUser,profileTeam,selectedModel,3,["course"]),false);
    assert.equal(await ready(otherUser,profileTeam,selectedModel,3,["teacher"]),false);
    await db.query("update instructor_intakes set answers=$1 where id=$2",[{...answers,residence:"변경된거주지표본"},profileId]);
    assert.equal(await generation("intake",profileId),gen);
    await db.query("update instructor_intakes set answers=$1 where id=$2",[{...answers,realName:"새강사실명표본"},profileId]);
    const renamed = await generation("intake",profileId);
    assert.ok(renamed && renamed!==gen);
    assert.equal(await save(gen,[[1,0,0]],selectedModel),false);
    assert.deepEqual(await match(scope),[]);
    await db.query("update instructor_intakes set answers=$1 where id=$2",[{...answers,lectureItem:"개정수업분야"},profileId]);
    const revised = await generation("intake",profileId);
    assert.ok(revised && revised!==renamed);
    const [next] = await claim(true);
    assert.equal(next.generation,revised);
    assert.ok(next.body.includes("개정수업분야"));
    assert.ok(!next.body.includes(jobFields.lectureItem));
    assert.equal(await save(revised,[[1,0,0]],selectedModel),true);
    await db.query("delete from instructor_intakes where id=$1",[profileId]);
    assert.deepEqual(await match(scope),[]);
    assert.equal(await save(revised,[[1,0,0]],selectedModel),false);
    assert.equal(await generation("intake",profileId),undefined);
    const fresh = uuid(43);
    await db.query("insert into instructor_intakes(id,workspace_id,title,answers) values ($1,$2,'제목만 있는 강사',$3)",
      [fresh,profileTeam,{realName:profileAnswers.realName,email:profileAnswers.email}]);
    assert.equal(await generation("intake",fresh),undefined);
    await db.query("update instructor_intakes set answers=$1 where id=$2",[jobFields,fresh]);
    assert.ok(await generation("intake",fresh));
  });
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
  await t.test("문서 v2 워커·기존 워커 호환, 안내 열람 회수, 삭제 후 복원 시 세대 교체",async () => {
    const docModel = "doc-model";
    const guideGen = await generation("guide",guideId), docGen = await generation("document",docId);
    assert.ok(guideGen && docGen);
    const scope = {actor:docUser,workspace:docTeam,model:docModel,types:["document"]};
    async function claim(v2: boolean) {
      return db.transaction(async tx => {
        await tx.exec("set local role service_role");
        type Claimed = {generation:string; token:string; title:string; body:string; format:"text"|"html"; identifiers:(string|null)[]};
        const rpc = v2 ? "public.claim_search_source_v2" : "public.claim_search_source";
        return (await tx.query<Claimed>("select * from "+rpc+"($1,$2,3)",[docTeam,docModel])).rows;
      });
    }
    const [legacy] = await claim(false);
    assert.equal(legacy.generation,await generation("course",docCourse));
    const generic = await db.transaction(async tx => {
      await tx.exec("set local role service_role");
      return (await tx.query<{format:string;title:string}>(
        "select format,title from public.claim_search_source_v2($1,'format-fixture',3)",[team])).rows[0];
    });
    assert.deepEqual(generic,{format:"text",title:""});
    assert.equal(await save(legacy.generation,[[1,0,0]],docModel),true);
    assert.deepEqual(await claim(false),[]);
    const v2 = [...await claim(true),...await claim(true)];
    assert.equal(v2.length,2);
    const guide = v2.find(row=>row.generation===guideGen), doc = v2.find(row=>row.generation===docGen);
    assert.ok(guide?.token && doc?.token);
    assert.equal(guide.format,"html");
    assert.equal(guide.title,"안내 제목");
    assert.match(guide.body,/<p>안내 본문<\/p>/);
    assert.ok(guide.identifiers.includes("작성표본") && guide.identifiers.includes("수정표본"));
    assert.equal(doc.format,"text");
    assert.equal(doc.title,"문서 제목");
    assert.match(doc.body,/강의문서 본문/);
    assert.ok(doc.body.includes("synthetic-mail@example.invalid"));
    const chunks = prepareSourceChunks(doc).join(" ");
    for (const visible of ["자료 카드 제목","자료 카드 설명","자료 열기"]) {
      assert.ok(doc.body.includes(visible));
      assert.ok(chunks.includes(visible));
    }
    assert.doesNotMatch(doc.body,/https?:|card-image-secret|image-attribute-secret/);
    assert.doesNotMatch(chunks,/synthetic-mail|example\.invalid/);
    assert.ok(doc.identifiers.includes("합성강사"));
    assert.deepEqual(await claim(true),[]);
    assert.equal(await save(guideGen,[[1,0,0]],docModel),true);
    assert.equal(await ready(docUser,docTeam,docModel,3,["document"]),true);
    assert.deepEqual((await match(scope)).map(hit=>[hit.source_id,hit.url]),[["guide:"+guideId+":0","/services/guide-pages/"+guideId]]);
    await db.query("delete from guide_readers where workspace_id=$1 and user_id=$2",[docTeam,docUser]);
    assert.deepEqual(await match(scope),[]);
    assert.equal(await ready(docUser,docTeam,docModel,3,["document"]),false);
    assert.equal(await save(docGen,[[1,0,0]],docModel),true);
    assert.deepEqual((await match(scope)).map(hit=>[hit.source_id,hit.url]),[["document:"+docId+":0","/services/instagram-management/documents/"+docId]]);
    await db.query("update course_documents set deleted_at=now() where id=$1",[docId]);
    assert.deepEqual(await match(scope),[]);
    assert.equal(await ready(docUser,docTeam,docModel,3,["document"]),false);
    assert.equal(await save(docGen,[[1,0,0]],docModel),false);
    await db.query("update course_documents set deleted_at=null where id=$1",[docId]);
    const restored = await generation("document",docId);
    assert.ok(restored && restored!==docGen);
    assert.equal(await save(docGen,[[1,0,0]],docModel),false);
    assert.equal(await save(restored,[[1,0,0]],docModel),true);
    assert.deepEqual((await match(scope)).map(hit=>hit.title),["문서 제목"]);
    await db.query("update courses set workspace_id=$1 where id=$2",[otherTeam,docCourse]);
    assert.deepEqual(await match(scope),[]);
    assert.equal(await ready(docUser,docTeam,docModel,3,["document"]),false);
  });
  for (const role of ["anon","authenticated"]) {
    for (const sql of [
      "select * from search_private.semantic_sources",
      "select * from search_private.reconcile_semantic_sources()",
      "select public.save_search_vectors(null,'fixture-model',3,'[]')",
      "select * from public.match_search(null,null,'fixture-model',3,null,null,1,0.1)",
      "select * from public.claim_search_source(null,'fixture-model',3)",
      "select * from public.claim_search_source_v2(null,'fixture-model',3)",
      "select * from public.read_search_source_batch(null,null,1)",
      "select public.defer_search_source(null)",
      "select public.search_vectors_ready(null,null,'fixture-model',3,null)",
    ]) {
      await assert.rejects(db.transaction(async tx => { await tx.exec("set local role " + role); await tx.query(sql); }),
        (error: {code?:string}) => error.code==="42501");
    }
  }
  await t.test("등록된 링크의 워커 입력·내부 경로·게시 원본·복구",()=>testSemanticCourseLinks(db,save));
  await t.test("강의 차별점·유료 회차·혜택의 의미 검색",()=>testCurriculumVectors(db,save));
  await t.test("수강생 명단의 비식별 문맥 색인과 현재 권한 내 개인별 결과",()=>testStudentContexts(db,save));
  await t.test("안내 페이지와 인스타 강의 문서는 의미 검색 원본·벡터·재색인에서 제외한다", async () => {
    const migration = await readFile("supabase/migrations/20261218010000_exclude_search_sources.sql","utf8");
    await db.exec(migration.split("-- Semantic registry")[1].split("-- Discard derived fields")[0]);
    await db.query("update workspace_guide_pages set title='변경한 제외 안내문'");
    await db.query("update course_documents set title='변경한 제외 강의문서'");
    await db.query("select * from search_private.reconcile_semantic_sources()");
    for (const relation of ["semantic_origin_inputs","semantic_sources"]) {
      const r = await db.query("select from search_private."+relation+" where kind in ('guide','document')");
      assert.equal(r.rows.length,0);
    }
    assert.ok((await db.query("select from search_private.semantic_sources where kind='note' limit 1")).rows.length);
  });
  await t.test("의미 검색 워커부터 원본 삭제·권한 철회까지 실제 벡터 저장소를 사용한다", child => testSemanticWorkerLookup(db,child));

});
