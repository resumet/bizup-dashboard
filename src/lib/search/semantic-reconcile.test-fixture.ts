import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { PGlite } from "@electric-sql/pglite";

const id = (n:number) => "97000000-0000-4000-8000-"+String(n).padStart(12,"0");
const ws=id(1), remote=id(2), actor=id(3), other=id(4);
const course=id(10), note=id(11), event=id(12), guide=id(13), doc=id(14), intake=id(15), remoteNote=id(16);
const unchanged = {restored:0,removed:0,requeued:0};
type Source = {kind:string;source_id:string;generation:string;source_digest:string};
type Repair = typeof unchanged;
type Version = {model:string;dimensions:number;chunk_count:number;chunk_digest:string};
type Save = (generation:string,vectors:number[][],model:string,dimensions?:number)=>Promise<boolean>;

export async function testSemanticReconciliation(db:PGlite,save:Save) {
  await db.query("insert into workspaces values ($1),($2)",[ws,remote]);
  await db.query("insert into workspace_members values ($1,$2,'viewer'),($3,$4,'viewer')",[ws,actor,remote,other]);
  await db.query("insert into courses values ($1,$2,'대조 강의','표본강사','','1','기존 본문')",[course,ws]);
  await db.query("insert into workspace_notes values ($1,$2,'대조 노트','합성 기록','작성자'),($3,$4,'타사 노트','타사 기록','작성자')",
    [note,ws,remoteNote,remote]);
  await db.query("insert into shared_calendar_events values ($1,$2,'대조 일정','2026-12-01','운영 안건')",[event,ws]);
  await db.query("insert into workspace_guide_pages values ($1,$2,'대조 안내','html',null,'<p>안내 내용</p>','작성자','수정자')",[guide,ws]);
  await db.query("insert into course_documents values ($1,$2,$3,'대조 문서',$4,null,'강사')",[doc,ws,course,
    {type:"doc",content:[{type:"paragraph",content:[{type:"text",text:"문서 본문"}]}]}]);
  await db.query("insert into instructor_intakes(id,workspace_id,title,answers) values ($1,$2,'대조 입력서',$3)",[intake,ws,{lectureItem:"강의 업무"}]);
  const generation = async (source:string) => (await db.query<{generation:string}>(
    "select generation from search_private.semantic_sources where source_id=$1",[source])).rows[0]?.generation;
  const localGen = await generation(note), remoteGen = await generation(remoteNote);
  assert.ok(localGen && remoteGen);
  assert.equal(await save(localGen,[[1,0,0],[0,1,0]],"inspect"),true);
  assert.equal(await save(localGen,[[1,1,0]],"keep"),true);
  assert.equal(await save(localGen,[],"empty"),true);
  assert.equal(await save(remoteGen,[[1,0,0]],"remote"),true);
  await db.exec(await readFile("supabase/migrations/20261217215824_reconcile_semantic_search.sql","utf8"));
  const reconcile = async () => (await db.query<Repair>("select * from search_private.reconcile_semantic_sources()")).rows[0];
  const sources = async (team:string) => (await db.query<Source>(
    "select kind,source_id,generation,encode(source_digest,'hex') source_digest from search_private.semantic_sources where workspace_id=$1 order by kind",[team])).rows;
  const versions = async (gen:string) => (await db.query<Version>(
    "select model,dimensions,chunk_count,encode(chunk_digest,'hex') chunk_digest from search_private.semantic_versions where generation=$1 order by model,dimensions",[gen])).rows;
  const claims = async (team:string,model:string) => db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query<{generation:string;token:string}>("select generation,token from public.claim_search_source_v2($1,$2,3)",[team,model])).rows;
  });

  assert.deepEqual(await reconcile(),unchanged);
  assert.equal(await generation(note),localGen);
  const originalVersions = await versions(localGen);
  assert.deepEqual(originalVersions.map(v=>[v.model,v.chunk_count]),[["empty",0],["inspect",2],["keep",1]]);
  for (const v of originalVersions) assert.ok(v.chunk_digest);
  const originals = await sources(ws), remoteOriginals = await sources(remote), remoteVersions=await versions(remoteGen);
  assert.deepEqual(originals.map(s=>s.kind),["course","document","event","guide","intake","note"]);
  assert.ok(originals.every(s=>s.source_digest));
  type Input = {body:string; identifiers:(string|null)[]; format:string; title:string};
  const readOne = (gen:string|null) => db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query<Input>("select * from search_private.semantic_input($1)",[gen])).rows;
  });
  const readBatch = () => db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query("select * from public.read_search_source_batch($1,null,100)",[ws])).rows;
  });
  const originalInputs = new Map<string,Input[]>();
  for (const s of [...originals,...remoteOriginals]) {
    const rows = await readOne(s.generation);
    assert.equal(rows.length,1,s.kind);
    assert.ok(rows[0].body.length>0,s.kind);
    assert.deepEqual(Object.keys(rows[0]).sort(),["body","format","identifiers","title"]);
    originalInputs.set(s.generation,rows);
  }
  const originalBatch = await readBatch();
  assert.equal(originalBatch.length,6);
  await db.exec(await readFile("supabase/migrations/20261217220412_lookup_semantic_input_by_source.sql","utf8"));
  for (const [gen,rows] of originalInputs) assert.deepEqual(await readOne(gen),rows,gen);
  assert.deepEqual(await readBatch(),originalBatch);
  assert.deepEqual(await readOne(id(999)),[]);
  assert.deepEqual(await readOne(null),[]);
  for (const s of originals.filter(s=>s.generation!==localGen)) {
    assert.equal(await save(s.generation,[],"inspect"),true);
    assert.equal(await save(s.generation,[],"empty"),true);
  }
  assert.deepEqual(await claims(ws,"empty"),[]);
  for (const fault of ["missing vector","wrong vector"]) {
    if (fault==="missing vector") {
      await db.query("delete from search_private.semantic_vectors where generation=$1 and model='inspect' and chunk_index=(select min(chunk_index) from search_private.semantic_vectors where generation=$1 and model='inspect')",[localGen]);
    } else {
      await db.query("update search_private.semantic_vectors set embedding='[0,0,1]' where generation=$1 and model='inspect' and chunk_index=(select min(chunk_index) from search_private.semantic_vectors where generation=$1 and model='inspect')",[localGen]);
    }
    assert.deepEqual(await reconcile(),{...unchanged,requeued:1},fault);
    assert.deepEqual(await versions(localGen),originalVersions.filter(v=>v.model!=="inspect"),fault);
    assert.deepEqual(await sources(ws),originals,fault);
    assert.deepEqual(await reconcile(),unchanged,fault);
    assert.deepEqual((await claims(ws,"inspect")).map(row=>row.generation),[localGen],fault);
    assert.deepEqual(await claims(ws,"empty"),[],fault);
    assert.equal(await save(localGen,[[1,0,0],[0,1,0]],"inspect"),true);
    assert.deepEqual(await versions(localGen),originalVersions,fault);
  }
  await db.query("delete from search_private.semantic_sources where workspace_id=$1",[ws]);
  assert.deepEqual(await reconcile(),{...unchanged,restored:6});
  assert.deepEqual(await readOne(localGen),[]);
  const restored = await sources(ws);
  assert.deepEqual(restored.map(s=>[s.kind,s.source_id,s.source_digest]),originals.map(s=>[s.kind,s.source_id,s.source_digest]));
  const oldGens = restored.map(s=>s.generation);
  for (const gen of oldGens) assert.equal(await save(gen,[[1,0,0]],"superseded"),true);
  const claimed:string[] = [];
  for (let i=0;i<restored.length;i++) {
    const [claim] = await claims(ws,"in-flight");
    claimed.push(claim.generation);
  }
  assert.deepEqual(claimed.sort(),[...oldGens].sort());
  await db.transaction(async tx=>{
    await tx.exec("set local session_replication_role=replica");
    await tx.query("update courses set course_differentiation='새로운 강의 본문' where id=$1",[course]);
    await tx.query("update workspace_notes set search_text='변경된 회의 메모' where id=$1",[note]);
    await tx.query("update shared_calendar_events set notes='변경된 일정 메모' where id=$1",[event]);
    await tx.query("update workspace_guide_pages set html_source='<p>변경된 안내</p>' where id=$1",[guide]);
    await tx.query("update course_documents set title='변경된 문서 제목' where id=$1",[doc]);
    await tx.query("update instructor_intakes set answers=$1 where id=$2",[{lectureItem:"수정 업무"},intake]);
  });
  assert.deepEqual(await sources(ws),restored);
  assert.deepEqual(await reconcile(),{...unchanged,restored:6});
  const repaired = await sources(ws);
  assert.equal(repaired.length,6);
  for (const [i,s] of repaired.entries()) {
    assert.equal(s.source_id,restored[i].source_id);
    assert.notEqual(s.generation,restored[i].generation,s.kind);
    assert.notEqual(s.source_digest,restored[i].source_digest,s.kind);
    assert.equal(await save(restored[i].generation,[[1,0,0]],"in-flight"),false);
  }
  for (const tbl of ["semantic_versions","semantic_vectors","semantic_leases"]) {
    assert.deepEqual((await db.query(`select generation from search_private.${tbl} where generation=any($1::uuid[])`,[oldGens])).rows,[]);
  }
  assert.deepEqual(await reconcile(),unchanged);
  assert.deepEqual(await sources(remote),remoteOriginals);
  assert.deepEqual(await versions(remoteGen),remoteVersions);
  const linkedDoc = repaired.find(s=>s.source_id===doc)!;
  assert.equal(await save(linkedDoc.generation,[[1,0,0]],"moved-course"),true);
  await db.query("update courses set workspace_id=$1 where id=$2",[remote,course]);
  assert.equal(await generation(doc),undefined);
  assert.deepEqual(await versions(linkedDoc.generation),[]);
  assert.deepEqual(await reconcile(),unchanged);
  await db.query("update courses set workspace_id=$1 where id=$2",[ws,course]);
  const afterMove = await generation(doc);
  assert.ok(afterMove && afterMove!==linkedDoc.generation);
  assert.equal(await save(linkedDoc.generation,[[1,0,0]],"moved-course"),false);
  assert.equal(await save(afterMove,[[1,0,0]],"moved-course"),true);
  assert.deepEqual(await reconcile(),unchanged);
  const remoteScope = (userId:string,workspaceId:string) => db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query<{source_id:string}>("select source_id from public.match_search($1,$2,'remote',3,'[1,0,0]',null,20,0.1)",
      [userId,workspaceId])).rows.map(row=>row.source_id);
  });
  assert.deepEqual(await remoteScope(other,remote),["note:"+remoteNote+":0"]);
  assert.deepEqual(await remoteScope(actor,remote),[]);
  assert.deepEqual(await remoteScope(actor,ws),[]);
  const [active] = await claims(remote,"after-repair");
  assert.equal(active.generation,remoteGen);
  await db.query("update workspace_notes set search_text='작업 중 수정된 노트' where id=$1",[remoteNote]);
  assert.equal(await save(active.generation,[[1,0,0]],"after-repair"),false);
  const orphanGen = await generation(remoteNote);
  assert.ok(orphanGen && orphanGen!==remoteGen);
  assert.equal(await save(orphanGen,[[1,0,0]],"remote"),true);
  await db.transaction(async tx=>{
    await tx.exec("set local session_replication_role=replica");
    await tx.query("delete from workspace_notes where id=$1",[remoteNote]);
  });
  const orphan = await reconcile();
  assert.deepEqual(orphan,{...unchanged,removed:1});
  assert.equal(await generation(remoteNote),undefined);
  assert.deepEqual(await versions(orphanGen),[]);
  assert.equal(await save(orphanGen,[[1,0,0]],"orphan"),false);
  assert.deepEqual(await reconcile(),unchanged);
}
