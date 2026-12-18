import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { PGlite } from "@electric-sql/pglite";
import type { SearchHit } from "./model";

type Reply = {status:number;results:SearchHit[];result_mode?:string};
type LinkIntent = {col:string;label:string;subject:string;cohort:string};

export async function testCourseCohortSearch(db: PGlite) {
  // The earlier, isolated source tests install their RPC dependencies in separate databases.
  for (const name of ["20261217231801_search_student_rosters_by_status","20261217225428_search_common_link_catalog"]) {
    const migration = await readFile("supabase/migrations/"+name+".sql","utf8");
    const end = migration.indexOf("create or replace function public.run_dashboard_search");
    assert.ok(end>0);
    await db.exec(migration.slice(0,end));
  }
  const [ws, outside, reader, stranger, first, second, third, thirteenth, unrelated, differentTeacher, privateCopy, dashboard] =
    Array.from({length:12},()=>crypto.randomUUID());
  const courseName = "구매기획실무";
  const teacher = "초코라떼";
  const alias = "대시보드합성강사";
  await db.query("insert into workspaces values($1,false),($2,false)",[ws,outside]);
  await db.query("insert into auth.users(id) values($1),($2)",[reader,stranger]);
  await db.query("insert into workspace_members values($1,$2,'viewer'),($3,$4,'viewer')",[ws,reader,outside,stranger]);
  for (const [id,workspace,instructor,nickname,name,cohort] of [
    [first,ws,teacher,alias,courseName,"1"],[second,ws,teacher,alias,courseName,"2기"],
    [third,ws,teacher,alias,courseName,"3"],[thirteenth,ws,teacher,alias,courseName,"13기"],
    [unrelated,ws,"별도강사","별도닉","합성회계실습","3"],[differentTeacher,ws,"별도강사","별도닉",courseName,"13"],
    [privateCopy,outside,teacher,alias,courseName,"3"],
  ]) {
    await db.query(`insert into courses(id,workspace_id,instructor_name,instructor_nickname,name,cohort,status,free_webinar_at,basic_payment_page_link)
      values($1,$2,$3,$4,$5,$6,'ongoing',now(),'https://fixture.invalid/payment')`,[id,workspace,instructor,nickname,name,cohort]);
  }
  await db.query("insert into ad_performance_dashboards(id,workspace_id,course_id,service_scope) values($1,$2,$3,'bizup')",[dashboard,ws,third]);
  await db.query(`insert into ad_performance_dashboard_metrics(dashboard_id,metric_date,google_spend)
    values($1,(now() at time zone 'Asia/Seoul')::date-1,9123456)`,[dashboard]);

  const run = (q:string,types:string[] | null=null,links:LinkIntent[]=[],actor=reader,workspace=ws) => db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    return (await tx.query<{reply:Reply}>("select public.run_dashboard_search($1,$2,$3,$4,20,$5::jsonb) reply",
      [actor,workspace,q,types,JSON.stringify(links)])).rows[0].reply;
  });
  const adQuery = "9,123,456원";
  const paymentQuery = "초코라떼 3기 결제 링크";
  const links = [{col:"basic_payment_page_link",label:"결제 링크",subject:teacher,cohort:"3기"}];
  const beforePayment = await run(paymentQuery,["link"],links);
  assert.ok(beforePayment.results.some(hit=>hit.source_id===third+":basic_payment_page_link"));
  const beforeRefund = await run("환불 많은 강의");
  assert.equal(beforeRefund.result_mode,"refund_ranking");
  for (const types of [null,["ad"]]) {
    assert.ok((await run(adQuery,types)).results.some(hit=>hit.source_id.startsWith("ad:"+dashboard+":")));
  }
  // The main keyword fixture does not otherwise install the session-bound ledger RPC.
  await db.exec("create schema ledger_private");
  await db.exec(await readFile("supabase/migrations/20261217234000_search_cash_ledger.sql","utf8"));
  await db.exec(await readFile("supabase/migrations/20261218012000_search_ledger_labels_once.sql","utf8"));
  await db.exec(await readFile("supabase/migrations/20261218014000_search_course_cohorts.sql","utf8"));
  for (const signature of ["public.search_cash_ledger_entries(uuid,text,integer)","search_private.daily_ad_hits(uuid,text,integer)"]) {
    assert.equal((await db.query<{missing:boolean}>("select to_regprocedure($1) is null missing",[signature])).rows[0].missing,true);
  }
  for (const [q,expected] of [
    ["초코라떼 3기",third],["초코라떼3기",third],["초코라떼 3 기",third],[alias+" 3기",third],
    [courseName+" 3기",third],["초코라떼 1기",first],["초코라떼 2기",second],["초코라떼 13기",thirteenth],
    ["별도강사 3기",unrelated],
  ]) {
    for (const types of [null,["course"],["course","student"]]) {
      const reply = await run(q,types);
      assert.equal(reply.status,200);
      assert.equal(reply.results[0]?.source_id,expected,q);
      assert.deepEqual(reply.results.filter(hit=>hit.source_type==="course").map(hit=>hit.source_id),[expected],q);
      assert.equal(reply.results[0].url,"/services/course-operations/"+expected);
    }
  }
  assert.deepEqual((await run("초코라떼 23기",["course"])).results,[]);
  assert.equal((await run("초코라떼3기",["course"],[],stranger)).status,403);
  assert.deepEqual((await run("초코라떼3기",["course"],[],stranger,outside)).results.map(hit=>hit.source_id),[privateCopy]);
  assert.deepEqual((await run(paymentQuery,["link"],links)).results,beforePayment.results);
  assert.deepEqual(await run("환불 많은 강의"),beforeRefund);
  for (const types of [null,["ad"],["ad","course"]]) {
    const reply = await run(adQuery,types);
    assert.equal(reply.status,200);
    assert.deepEqual(reply.results.filter(hit=>hit.source_id.startsWith("ad:") || hit.url.includes("metricDate=")),[]);
  }
}
