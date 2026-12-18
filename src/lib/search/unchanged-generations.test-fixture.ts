import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { PGlite } from "@electric-sql/pglite";
import { guideHtmlSearchFields } from "./document-input";

const id = (n:number) => "98000000-0000-4000-8000-"+String(n).padStart(12,"0");
const ws=id(1), otherWs=id(2), a=id(3), b=id(4), doc=id(5), note=id(6), rich=id(7), html=id(8), intake=id(9);
const originalHtml = "<p>운영 <a href='https://example.invalid/a'>준비</a></p>";
function editorContent(decorated:boolean, title="문서 자료") {
  const href=decorated ? "https://example.invalid/new" : "https://example.invalid/old";
  return {type:"doc",content:[
    {type:"paragraph",attrs:{align:decorated?"right":"left"},content:[
      {type:"text",text:title,marks:[{type:"link",attrs:{href}},...(decorated?[{type:"bold"}]:[])]},
    ]},
    {type:"buttonLink",attrs:{href,label:"버튼 이름"}},
    {type:"linkPreview",attrs:{href,title:"카드 이름",description:"설명",image:href+"/image"}},
  ]};
}

type Save = (gen:string,vectors:number[][],model:string)=>Promise<boolean>;
export async function testUnchangedGenerations(db:PGlite,save:Save) {
  await db.exec(await readFile("supabase/migrations/20261217220807_preserve_unchanged_search_generations.sql","utf8"));
  await db.query("insert into workspaces values ($1),($2)",[ws,otherWs]);
  await db.query("insert into courses values ($1,$2,'첫 강의','표본강사','','1','정보'),($3,$2,'다음 강의','표본강사','','2','정보')",[a,ws,b]);
  await db.query("insert into workspace_notes values ($1,$2,'최초 요약','운영 회의 기록','작성표본')",[note,ws]);
  await db.query("insert into course_documents values ($1,$2,$3,'문서', $4, null,'작성표본')",[doc,ws,a,editorContent(false)]);
  await db.query("insert into workspace_guide_pages(id,workspace_id,title,editor_mode,content,created_by_name) values ($1,$2,'안내 문서','rich',$3,'안내작성')",[rich,ws,editorContent(false)]);
  await db.query("insert into workspace_guide_pages(id,workspace_id,title,editor_mode,html_source,created_by_name) values ($1,$2,'HTML 안내','html',$3,'안내작성')",
    [html,ws,originalHtml]);
  const baseAnswers = {realName:"강사표본",lectureItem:"강의 운영",instagramAccountId:"fixture-old"};
  await db.query("insert into instructor_intakes(id,workspace_id,title,answers) values ($1,$2,'입력서',$3)",[intake,ws,baseAnswers]);
  const sourceIds = [note,doc,rich,html,intake];
  const gen = async (source:string) => (await db.query<{generation:string}>(
    "select generation from search_private.semantic_sources where source_id=$1",[source])).rows[0]?.generation;
  const state = async (source:string) => {
    const generation = await gen(source);
    assert.ok(generation);
    const models = (await db.query<{model:string;vectors:string[]}>(
      "select model,array_agg(embedding::text order by chunk_index) vectors from search_private.semantic_vectors where generation=$1 group by model order by model",[generation])).rows;
    const leases = (await db.query<{token:string}>(
      "select token from search_private.semantic_leases where generation=$1 and model='working'",[generation])).rows;
    return {generation,models,leases};
  };
  const active = (await db.query<{generation:string}>("select generation from search_private.semantic_sources where workspace_id=$1",[ws])).rows;
  for (const row of active) {
    assert.equal(await save(row.generation,[[1,0,0]],"complete-a"),true);
    assert.equal(await save(row.generation,[[0,1,0],[0,0,1]],"complete-b"),true);
    await db.transaction(async tx=>{
      await tx.exec("set local role service_role");
      assert.equal((await tx.query("select generation from public.claim_search_source_v2($1,'working',3)",[ws])).rows.length,1);
    });
  }
  const before = await Promise.all(sourceIds.map(state));
  for (const row of before) {
    assert.equal(row.models.length,2);
    assert.equal(row.leases.length,1);
  }
  await db.query("update workspace_guide_pages set html_search_fingerprint=$1 where id=$2",[guideHtmlSearchFields(originalHtml).html_search_fingerprint,html]);
  assert.deepEqual(await state(html),before[sourceIds.indexOf(html)]);
  await db.query("update workspace_notes set summary='다른 목록 요약' where id=$1",[note]);
  await db.query("update course_documents set course_id=$1,content=$2 where id=$3",[b,editorContent(true),doc]);
  await db.query("update workspace_guide_pages set content=$1 where id=$2",[editorContent(true),rich]);
  const decorated = "<section><b>운영</b> <a href='https://example.invalid/b'>준비</a><span hidden>다른 비공개 속성</span></section>";
  await db.query("update workspace_guide_pages set html_source=$1,html_search_fingerprint=$2 where id=$3",
    [decorated,guideHtmlSearchFields(decorated).html_search_fingerprint,html]);
  await db.query("update instructor_intakes set answers=$1 where id=$2",[{...baseAnswers,instagramAccountId:"fixture-new"},intake]);
  const after = await Promise.all(sourceIds.map(state));
  assert.deepEqual(after,before);
  const audit = () => db.query("select * from search_private.reconcile_semantic_sources()");
  assert.deepEqual((await audit()).rows,[{restored:0,removed:0,requeued:0}]);
  // A legacy writer leaves the old fingerprint unchanged while editing visible HTML.
  const changed = "<p>즉시 바뀐 본문</p>";
  await db.query("update workspace_guide_pages set html_source=$1 where id=$2",[changed,html]);
  await db.query("update workspace_guide_pages set content=$1 where id=$2",[editorContent(true,"새로 쓴 본문"),rich]);
  await db.query("update course_documents set instructor_name='새마스킹이름' where id=$1",[doc]);
  await db.query("update instructor_intakes set answers=$1 where id=$2",[{...baseAnswers,realName:"새강사표본"},intake]);
  await db.query("update workspace_notes set workspace_id=$1 where id=$2",[otherWs,note]);
  for (const [i,source] of sourceIds.entries()) {
    const current = await state(source);
    assert.notEqual(current.generation,before[i].generation,source);
    assert.deepEqual(current.models,[]);
    assert.deepEqual(current.leases,[]);
    assert.equal(await save(before[i].generation,[[1,0,0]],"working"),false);
  }
  const changedGen=await gen(html);
  assert.ok(changedGen);
  const input = await db.query<{body:string}>("select body from search_private.semantic_input($1)",[changedGen]);
  assert.equal(input.rows[0].body,changed);
  const beforeDelete=await gen(doc);
  assert.ok(beforeDelete);
  await db.query("update course_documents set deleted_at=now() where id=$1",[doc]);
  assert.equal(await gen(doc),undefined);
  await db.query("update course_documents set deleted_at=null where id=$1",[doc]);
  const recovered=await gen(doc);
  assert.ok(recovered && recovered!==beforeDelete);
  assert.equal(await save(beforeDelete,[[1,0,0]],"working"),false);
  assert.deepEqual((await audit()).rows,[{restored:0,removed:0,requeued:0}]);
}
