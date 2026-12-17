import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { PGlite } from "@electric-sql/pglite";
import { prepareSourceChunks, type SearchSourceInput } from "./document-input";
import type { SearchHit } from "./model";

const path = "supabase/migrations/20261217222517_search_course_curriculum_inputs.sql";
const id = (n:number) => "94000000-0000-4000-8000-"+String(n).padStart(12,"0");
const ws=id(1), otherWs=id(2), actor=id(3), other=id(4), course=id(5), unrelated=id(6);
const session = {id:id(70),number:4,title:"공개회차제목",details:"공개실습내용 https://fixture.invalid/privatelessonurl",date:"2026-09-23",
  format:"오프라인",timeUndecided:true,time:"23:47",privateAnnotation:"비공개필드값표본",privateSite:"https://fixture.invalid/privatesite"};
const gift = {id:id(80),name:"공개혜택이름",format:"PDF",valueWon:7654321,privateGiftCode:"비공개혜택코드"};
const markers = ["공개차별점","공개회차제목","공개실습내용","2026-09-23","오프라인","공개혜택이름","PDF"];
const privateValues = [id(70),id(80),"privateAnnotation","비공개필드값표본","privateGiftCode","비공개혜택코드","privatelessonurl","privatesite","fixture.invalid","23:47"];

async function createCourses(db:PGlite) {
  await db.query("insert into workspaces(id) values ($1),($2)",[ws,otherWs]);
  await db.query("insert into workspace_members values ($1,$2,'viewer'),($3,$4,'operator')",[ws,actor,otherWs,other]);
  for (const [source,team] of [[course,ws],[unrelated,otherWs]]) {
    await db.query(`insert into courses(id,workspace_id,name,instructor_name,course_differentiation,paid_course_sessions,paid_course_gifts)
      values ($1,$2,'수업정보 표본','합성강사','공개차별점',$3,$4)`,[source,team,[session],[gift]]);
  }
}

export async function testCurriculumKeywords(db:PGlite) {
  const migration = await readFile(path,"utf8");
  const sharedEnd = migration.indexOf("alter table search_private.semantic_sources");
  assert.ok(sharedEnd>0 && migration.slice(0,sharedEnd).includes("curriculum_search_text"));
  await db.exec(migration.slice(0,sharedEnd));
  const keyword = migration.match(/create or replace function public\.search_dashboard_keywords\([\s\S]*?\$\$;/i);
  assert.ok(keyword,"search_dashboard_keywords definition");
  await db.exec(keyword[0]);
  await createCourses(db);
  await db.query("insert into auth.users(id) values ($1),($2)",[actor,other]);
  const run = (q:string,person=actor,workspace=ws) => db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query<{reply:{status:number;results?:SearchHit[]}}>(
      "select public.run_dashboard_search($1,$2,$3,array['course_info'],20,'[]') reply",[person,workspace,q])).rows[0].reply;
  });
  for (const q of [...markers,"7,654,321"]) {
    const reply = await run(q);
    assert.equal(reply.status,200);
    assert.deepEqual(reply.results?.map(h=>[h.source_type,h.source_id,h.url]),[["course_info","info:"+course,"/services/course-operations/"+course+"/information"]],q);
  }
  for (const q of privateValues) assert.deepEqual((await run(q)).results,[],q);
  assert.equal((await run(markers[0],other,ws)).status,403);
  assert.deepEqual((await run(markers[0],other,otherWs)).results?.map(h=>h.source_id),["info:"+unrelated]);
}

type Save = (generation:string,vectors:number[][],model:string)=>Promise<boolean>;
export async function testCurriculumVectors(db:PGlite,save:Save) {
  await db.exec("alter table courses add column paid_course_sessions jsonb, add column paid_course_gifts jsonb");
  await createCourses(db);
  await db.exec(await readFile(path,"utf8"));
  const generation = (source=course) => db.query<{generation:string}>(
    "select generation from search_private.semantic_sources where kind='course_info' and source_id=$1",[source]).then(r=>r.rows[0]?.generation);
  const gen=await generation();
  assert.ok(gen);
  const batch = await db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query<SearchSourceInput & {generation:string;kind:string}>(
      "select * from public.read_search_source_batch($1,null,100) where kind='course_info'",[ws])).rows;
  });
  assert.equal(batch.length,1);
  assert.equal(batch[0].generation,gen);
  const claimed = await db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    const rows=[];
    for (let n=0;n<2;n++) rows.push(...(await tx.query<SearchSourceInput & {generation:string}>("select * from public.claim_search_source_v2($1,'curriculum',3)",[ws])).rows);
    return rows.find(s=>s.generation===gen);
  });
  assert.ok(claimed);
  assert.equal(claimed.body,batch[0].body);
  const body=claimed.body??"";
  const chunks=prepareSourceChunks(claimed).join(" ");
  for (const q of markers) {
    assert.ok(body.includes(q),q);
    assert.ok(chunks.includes(q),q);
  }
  assert.ok(body.replace(/,/g,"").includes("7654321"));
  for (const token of privateValues) {
    assert.ok(!JSON.stringify(claimed).includes(token),token);
    assert.ok(!chunks.includes(token),token);
  }
  const matches=async(person=actor,workspace=ws,types:string[]|null=["course_info"])=>db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query<SearchHit>("select * from public.match_search($1,$2,'curriculum',3,'[1,0,0]',$3,20,0.1)",[person,workspace,types])).rows;
  });
  const ready = async() => (await db.query<{ready:boolean}>(
    "select public.search_vectors_ready($1,$2,'curriculum',3,array['course_info']) ready",[actor,ws])).rows[0].ready;
  assert.equal(await ready(),false);
  assert.equal(await save(gen,[[1,0,0]],"curriculum"),true);
  assert.equal(await ready(),true);
  assert.equal(await save((await generation(unrelated))!,[[1,0,0]],"curriculum"),true);
  const [hit]=await matches();
  assert.deepEqual([hit.source_type,hit.source_id,hit.url],["course_info","info:"+course,"/services/course-operations/"+course+"/information"]);
  assert.deepEqual(await matches(actor,ws,null),[hit]);
  assert.deepEqual(await matches(actor,ws,["course"]),[]);
  assert.deepEqual(await matches(other,ws),[]);
  assert.deepEqual((await matches(other,otherWs)).map(h=>h.source_id),["info:"+unrelated]);
  const urlOnly={...session,id:id(71),details:"공개실습내용 https://different.invalid/newurl",privateAnnotation:"새 비공개 메모"};
  await db.query("update courses set paid_course_sessions=$1,paid_course_gifts=$2 where id=$3",[[urlOnly],[{...gift,id:id(81)}],course]);
  assert.equal(await generation(),gen);
  assert.deepEqual(await matches(),[hit]);
  await db.query("update courses set paid_course_gifts=$1 where id=$2",[[{...gift,name:"수정혜택"}],course]);
  const revised = await generation();
  assert.ok(revised && revised!==gen);
  assert.equal(await ready(),false);
  assert.equal(await save(gen,[[1,0,0]],"curriculum"),false);
  assert.equal(await save(revised,[[1,0,0]],"curriculum"),true);
  await db.query("update courses set course_differentiation='',paid_course_sessions=$1,paid_course_gifts=$2 where id=$3",[
    [{id:id(70),privateAnnotation:"비공개필드값표본",details:"https://fixture.invalid/private-only"}],[{id:id(80),privateGiftCode:"비공개혜택코드"}],course]);
  assert.equal(await generation(),undefined);
  assert.deepEqual(await matches(),[]);
  assert.equal(await save(revised,[[1,0,0]],"curriculum"),false);
  await db.query("update courses set paid_course_gifts=$1 where id=$2",[[gift],course]);
  const fresh=await generation();
  assert.ok(fresh && fresh!==revised);
  await db.query("delete from courses where id=$1",[course]);
  assert.equal(await generation(),undefined);
  assert.equal(await save(fresh,[[1,0,0]],"curriculum"),false);
}
