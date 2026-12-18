import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { PGlite } from "@electric-sql/pglite";
import type { SearchHit } from "./model";

export async function testShortRosterTerms(db: PGlite) {
  const [ws,otherWs,actor,outsider,course,otherCourse,job,wrongJob,paid,same,old,foreign,note] =
    Array.from({length:13},()=>crypto.randomUUID());
  const free = (row:number) => "free:"+course+":"+row;
  const enrollment = (key:string) => "enrollment:"+key;
  await db.query("insert into workspaces values ($1,false),($2,false)",[ws,otherWs]);
  await db.query("insert into auth.users(id) values ($1),($2)",[actor,outsider]);
  await db.query("insert into workspace_members values ($1,$2,'viewer'),($3,$4,'operator')",[ws,actor,otherWs,outsider]);
  await db.query("insert into courses(id,workspace_id,name) values ($1,$2,'명단검증강의'),($3,$4,'외부표본')",[course,ws,otherCourse,otherWs]);
  const applicants = [
    {username:"가라가",email:"roster-free@example.invalid",phone:"010-0000-1389"},
    {username:"가가라"},
    {username:"특%_𠮷"},
    {username:"가중라"},
    {username:"상당히긴표본검색문구"},
  ];
  await db.query("insert into course_free_students(course_id,rows) values ($1,$2),($3,$4)",
    [course,JSON.stringify(applicants),otherCourse,JSON.stringify([applicants[0]])]);
  await db.query("insert into course_jobs values ($1,$2,'유료검증',true,$3,1),($4,$2,'타사강의연결',true,$5,1)",[job,ws,course,wrongJob,otherCourse]);
  await db.query(`insert into job_enrollments(id,job_id,normalized_values,normalized_phone,version)
    values ($1,$2,$3,'01000001389',1),($4,$2,$5,'',1),($6,$2,$7,'',2),($8,$9,$3,'',1)`,
    [paid,job,{customerName:"계정라가",studentName:"등록가가",memo:"특%_𠮷 상당히긴표본검색문구"},same,{customerName:"가중라"},
      old,{customerName:"활성변경"},foreign,wrongJob]);
  await db.query("insert into workspace_notes values($1,$2,'비명단 표본','라가')",[note,ws]);
  const original = await db.query<{definition:string}>(
    "select pg_get_functiondef('public.search_dashboard_keywords(uuid,uuid,text,text[],integer)'::regprocedure) definition");
  await db.exec(original.rows[0].definition.replace("FUNCTION public.search_dashboard_keywords(", "FUNCTION public.fixture_old_short_search("));
  await db.exec("revoke all on function public.fixture_old_short_search(uuid,uuid,text,text[],integer) from public; grant execute on function public.fixture_old_short_search(uuid,uuid,text,text[],integer) to service_role");
  await db.exec(await readFile("supabase/migrations/20261218013000_index_short_roster_terms.sql","utf8"));

  async function compare(q:string,types:string[] | null=["student"],limit=100,member=actor,workspace=ws) {
    return db.transaction(async tx=>{
      await tx.exec("set local role service_role");
      const args = [member,workspace,q,types,limit];
      const before = await tx.query<SearchHit>("select * from public.fixture_old_short_search($1,$2,$3,$4,$5)",args);
      const after = await tx.query<SearchHit>("select * from public.search_dashboard_keywords($1,$2,$3,$4,$5)",args);
      assert.deepEqual(after.rows,before.rows,"구버전과 결과 행·순서·점수·주소 비교: "+q);
      return after.rows.map(row=>row.source_id);
    });
  }
  async function expect(q:string, ids:string[]) {
    assert.deepEqual((await compare(q)).sort(),[...ids].sort(),q);
  }
  await expect("라가",[free(1),enrollment(paid)]);
  await expect("가라",[free(1),free(2)]);
  await expect("가가",[free(2),enrollment(paid)]);
  await expect("중라",[free(4),enrollment(same)]);
  await expect("활성",[]);
  for (const term of ["가","라","가 라","라".normalize("NFD"),"Ｆ","％","%","_","%_","𠮷","_𠮷","1","38","89","1389","등록가가","상당히긴표본검색문구","a".repeat(150),"가".repeat(151)]) {
    await compare(term);
  }
  for (const term of ["%_","_𠮷","89","상당히긴표본검색문구"]) {
    const hits = await compare(term);
    assert.ok(hits.includes(enrollment(paid)));
    assert.ok(hits.some(key=>key.startsWith("free:")));
  }
  for (const types of [null,["student","document"],["document"],["teacher"],[]]) {
    for (const limit of [1,3,100]) await compare("라가",types,limit);
  }
  assert.deepEqual(await compare("라가",["document"]),["note:"+note+":0"]);
  assert.deepEqual(await compare("라가",["student"],100,outsider,ws),[]);
  assert.deepEqual(await compare("라가",["student"],100,actor,otherWs),[]);
  assert.deepEqual(await compare("라가",["student"],100,outsider,otherWs),["free:"+otherCourse+":1"]);
  await db.query("update workspace_members set role='unrecognized' where user_id=$1 and workspace_id=$2",[actor,ws]);
  await expect("라가",[]);
  await db.query("update workspace_members set role='viewer' where user_id=$1 and workspace_id=$2",[actor,ws]);
  for (const role of ["anon","authenticated"]) {
    const check = await db.query<{allowed:boolean}>(
      "select has_function_privilege($1,'public.search_dashboard_keywords(uuid,uuid,text,text[],integer)','execute') allowed",[role]);
    assert.equal(check.rows[0].allowed,false);
  }

  await db.query("update course_free_students set rows=$2 where course_id=$1",[course,JSON.stringify([{username:"겹겹끝"}])]);
  await db.query("update job_enrollments set normalized_values=$2,normalized_phone='' where id=$1",[paid,{studentName:"겹겹끝"}]);
  await expect("라가",[]);
  await expect("겹겹",[free(1),enrollment(paid)]);
  await expect("겹끝",[free(1),enrollment(paid)]);
  await db.query("update course_jobs set latest_version=2 where id=$1",[job]);
  await expect("겹끝",[free(1)]);
  await expect("활성",[enrollment(old)]);
  await db.query("delete from workspace_members where workspace_id=$1 and user_id=$2",[ws,actor]);
  await expect("활성",[]);
  await db.query("insert into workspace_members values($1,$2,'viewer')",[ws,actor]);
  await db.query("delete from job_enrollments where id=$1",[old]);
  await db.query("delete from course_free_students where course_id=$1",[course]);
  await expect("겹끝",[]);
  await expect("활성",[]);
}
