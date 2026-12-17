import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import type { SearchHit } from "./model";

const id = (n:number) => "90000000-0000-4000-8000-"+String(n).padStart(12,"0");
const local = id(1), remote = id(2), actor = id(3), other = id(4);
const types = ["course","schedule","teacher","link","course_info","student","document"];
const keyword = "계획검증";

type Scenario = {q:string; types:string[] | null; ws?:string; user?:string; limit?:number};
type Snapshot = {keyword:SearchHit[]; operational:SearchHit[]};

export async function compareSearchQueryPlans(db:PGlite, migration:string) {
  await db.transaction(async tx=>{
    await tx.exec("savepoint original_fixture");
    await tx.query("insert into workspaces(id) values ($1),($2)",[local,remote]);
    await tx.query("insert into workspace_members values ($1,$2,'operator'),($3,$4,'operator')",[local,actor,remote,other]);
    await tx.query("insert into guide_readers values ($1,$2)",[local,actor]);
    for (const [team,index] of [[local,100],[remote,200]] as const) {
      const course = id(index), job = id(index+1);
      await tx.query(`insert into courses(id,workspace_id,name,instructor_name,instructor_nickname,status,cohort,free_webinar_at,
        course_differentiation,payment_link) values ($1,$2,$3,$4,$5,'completed','1','2026-01-12T12:00:00Z',$6,$7)`,
        [course,team,keyword,keyword+"강사",keyword+" 별칭","순서를 바꾼 복합 검색","https://example.invalid/fixture"]);
      await tx.query("insert into course_free_students values ($1,$2)",[course,[{username:keyword+"무료",phone:"010-0000-8877"}]]);
      await tx.query("insert into course_jobs values ($1,$2,'유료 명단',true,$3,1)",[job,team,course]);
      await tx.query("insert into job_enrollments values ($1,$2,$3,'010-0000-8877',1)",[id(index+2),job,
        {studentName:keyword+"%수강생",customerName:keyword+"_주문자",email:"plan@example.invalid"}]);
      await tx.query("insert into workspace_notes values ($1,$2,$3,$4)",[id(index+3),team,"계획 검증","연결된노트 장기프로젝트업무요약"]);
      await tx.query("insert into workspace_guide_pages values ($1,$2,$3,'html',$4,null)",[id(index+4),team,keyword+"가이드","<p>장기프로젝트업무요약</p>"]);
      await tx.query("insert into course_schedule_drafts(id,workspace_id,topic,memo,scheduled_date) values ($1,$2,$3,$4,'2026-01-12')",
        [id(index+5),team,keyword+"일정","장기프로젝트업무요약"]);
      await tx.query("insert into instructor_intakes(id,workspace_id,title,course_id,answers) values ($1,$2,$3,$4,$5)",
        [id(index+6),team,keyword+"강사이력",course,{lectureItem:"장기프로젝트업무요약",phone:"010-0000-8877"}]);
      await tx.query("insert into course_phrase_templates(id,workspace_id,title,body) values ($1,$2,$3,$4),($5,$2,$6,$7)",
        [id(index+7),team,keyword,keyword+"%공통",id(index+8),"계획 검증","장기프로젝트업무요약"]);
      await tx.query("insert into course_wbs values ($1,$2,$3)",[course,team,[{id:"a",title:"일정준비",description:keyword,owner:"합성운영"}]]);
      await tx.query("insert into course_options values ($1,$2,$3,123456,123456)",[id(index+9),course,keyword+"옵션"]);
    }
    await tx.exec("analyze search_private.chunks; analyze search_private.enrollment_terms; analyze public.courses");
    const indexes = await tx.query<{name:string}>(`select i.relname name from pg_index x join pg_class i on i.oid=x.indexrelid
      where x.indisvalid and i.relname in ('dashboard_search_keywords_idx','enrollment_terms_trgm') order by 1`);
    assert.deepEqual(indexes.rows.map(i=>i.name),["dashboard_search_keywords_idx","enrollment_terms_trgm"]);
    const scenarios:Scenario[] = [
      {q:keyword,types:null},{q:keyword,types:[]},...types.map(type=>({q:keyword,types:[type]})),
      {q:keyword,types:["course","teacher","document"]},{q:keyword,types:["student","link","schedule","course_info"]},
      {q:keyword,types:[],limit:1},{q:keyword,types:null,limit:2},{q:keyword,types:null,limit:0},
      ...["계","계획","계 획 검 증","장기프로젝트업무요약","복합 순서를","%","_","8877","010-0000-8877",
        "PLAN@EXAMPLE.INVALID","2026-01-12","123,456","자료에없는질의",""].map(q=>({q,types:null})),
      {q:keyword,types:null,ws:remote,user:other},{q:keyword,types:null,ws:local,user:other},
    ];
    async function snapshot():Promise<Snapshot[]> {
      await tx.exec("set local role service_role");
      const results:Snapshot[] = [];
      for (const s of scenarios) {
        const ws=s.ws??local, limit=s.limit??50;
        const kw = await tx.query<SearchHit>("select * from public.search_dashboard_keywords($1,$2,$3,$4,$5)",
          [s.user??actor,ws,s.q,s.types,limit]);
        // The private function receives an already-authorized workspace from run_dashboard_search.
        const op = await tx.query<SearchHit>("select * from search_private.operational_hits($1,$2,$3,$4)",
          [ws,s.q,s.types,limit]);
        results.push({keyword:kw.rows,operational:op.rows});
      }
      await tx.exec("reset role");
      return results;
    }
    const before = await snapshot();
    const all = [...before[0].keyword,...before[0].operational];
    assert.deepEqual([...new Set(all.map(hit=>hit.source_type))].sort(),[...types].sort());
    assert.deepEqual([...new Set(all.map(hit=>hit.score))].sort((a,b)=>a-b),[65,85,105,110]);
    assert.equal(before.at(-1)?.keyword.length,0);
    const localIdentities = new Set(all.map(h=>h.source_id));
    const remoteSnapshot = before.at(-2)!;
    for (const hit of [...remoteSnapshot.keyword,...remoteSnapshot.operational]) assert.ok(!localIdentities.has(hit.source_id));
    for (const [n,s] of scenarios.entries()) {
      const rows = [...before[n].keyword,...before[n].operational];
      if (s.types) assert.ok(rows.every(hit=>s.types!.includes(hit.source_type)));
      if (s.types?.length===1 || s.q==="%" || s.q==="_" || s.q.includes("8877") || s.q==="2026-01-12") assert.ok(rows.length>0,s.q);
    }
    await tx.exec(migration);
    const after = await snapshot();
    for (const [index,s] of scenarios.entries()) assert.deepEqual(after[index],before[index],JSON.stringify(s));
    await tx.exec("rollback to savepoint original_fixture");
  });
}
