import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { PGlite } from "@electric-sql/pglite";
import type { SearchHit } from "./model";

const id = (n: number) => "97fa0000-0000-4000-8000-" + String(n).padStart(12, "0");
const ws = id(1), otherWs = id(2), actor = id(3), outsider = id(4);
const course = id(5), paidJob = id(6), generalJob = id(7);
const model = "synthetic-student-contexts";
const privateValues = {
  customerName: "합성주문성명", studentName: "합성수강성명", phone: "010-0000-2234", email: "private@example.invalid",
  paymentAmount: "7654321", optionName: "비공개선택값", memo: "민감메모표본", privateUrl: "https://example.invalid/private-token",
};
const freeValues = { ...privateValues, username: "합성무료성명" };
const sensitive = /합성(?:주문|수강|무료)성명|표본환불실수강명|010-?0000-?2234|private@|example\.invalid|7,?654,?321|비공개선택값|민감메모표본|private-token/i;
const archived = { refundedAt: "2026-12-14" };
const paidIds = [11, 12], partialIds = [13, 14], refundIds = [15, 16], generalId = 20;
type Context = { kind: string; generation: string; source_id: string; workspace_id: string };
type WorkerInput = { kind: string; generation: string; title: string; body: string };
type Save = (generation: string, vectors: number[][], model: string) => Promise<boolean>;

export async function testStudentContexts(db: PGlite, save: Save) {
  await db.exec(`create table public.course_free_students(course_id uuid primary key,rows jsonb);
    create table public.course_jobs(id uuid primary key,workspace_id uuid,name text,is_order_roster boolean,course_id uuid,latest_version int);
    create table public.job_enrollments(id uuid primary key,job_id uuid,version int,normalized_values jsonb);
    grant select on public.course_free_students, public.course_jobs, public.job_enrollments to service_role;`);
  await db.query("insert into workspaces values ($1),($2)", [ws, otherWs]);
  await db.query("insert into workspace_members values ($1,$2,'viewer'),($3,$4,'operator')", [ws, actor, otherWs, outsider]);
  await db.query("insert into courses(id,workspace_id,name,instructor_name,cohort) values ($1,$2,'합성 수업','표본강사','2')", [course, ws]);
  await db.query("insert into course_free_students values ($1,$2)", [course, JSON.stringify([freeValues, freeValues])]);
  await db.query("insert into course_jobs values ($1,$2,'유료 명단',true,$3,2),($4,$2,'일반 명단',false,null,2)", [paidJob, ws, course, generalJob]);
  const insert = (n: number, values: Record<string, unknown>, job = paidJob, version = 2) =>
    db.query("insert into job_enrollments values ($1,$2,$3,$4)", [id(n), job, version, { ...privateValues, ...values }]);
  await insert(11, {});
  await insert(12, { orderStatus: "전액환불" });
  await insert(13, { partialRefunded: true });
  await insert(14, { refundSource: "partial_refund" });
  await insert(15, { ...archived, refundStudentName: "표본환불실수강명" });
  await insert(16, { ...archived, refundSource: "order_roster_review", refundAmount: "1000" });
  await insert(17, { ...archived, refundSource: "before_webinar_payment", refundAmount: "1000" });
  await insert(18, { ...archived, refundSource: "order_roster_review", refundAmount: "" });
  await insert(19, { ...archived, refundSource: "order_roster_review" });
  await insert(generalId, {}, generalJob);
  await insert(21, {}, paidJob, 1);
  await db.exec(await readFile("supabase/migrations/20261217231800_search_student_contexts.sql", "utf8"));
  const contexts = async (workspace = ws) => (await db.query<Context>(
    "select kind,generation,source_id,workspace_id from search_private.semantic_sources where workspace_id=$1 and left(kind,8)='student_' order by kind", [workspace],
  )).rows;
  const match = (person = actor, workspace = ws, types: string[] | null = ["student"], limit = 100) => db.transaction(async tx => {
    await tx.exec("set local role service_role");
    return (await tx.query<SearchHit>("select * from public.match_search($1,$2,$3,3,'[1,0,0]',$4,$5,0.5)", [person, workspace, model, types, limit])).rows;
  });
  const ready = async (person = actor, workspace = ws) => (await db.query<{ ready: boolean }>(
    "select public.search_vectors_ready($1,$2,$3,3,array['student']) ready", [person, workspace, model],
  )).rows[0].ready;
  const initial = await contexts();
  assert.deepEqual(initial.map(row => [row.kind, row.source_id]), [
    ["student_free", course], ["student_paid", paidJob], ["student_partial", paidJob], ["student_refund", paidJob], ["student_roster", generalJob],
  ]);
  const batch = await db.transaction(async tx => {
    await tx.exec("set local role service_role");
    return (await tx.query<WorkerInput>("select * from public.read_search_source_batch($1,null,100) where left(kind,8)='student_'", [ws])).rows;
  });
  const initialSql = await readFile("supabase/migrations/20261217192212_integrated_keyword_search.sql", "utf8");
  const compactSql = initialSql.match(/create function search_private\.compact\(value text\)[\s\S]*?\$\$;/);
  assert.ok(compactSql);
  await db.exec(compactSql[0]);
  const statusSql = await readFile("supabase/migrations/20261217231801_search_student_rosters_by_status.sql", "utf8");
  const dashboardBoundary = statusSql.indexOf("create or replace function public.run_dashboard_search(");
  assert.ok(dashboardBoundary > 0);
  await db.exec(statusSql.slice(0, dashboardBoundary));
  await db.exec(await readFile("supabase/migrations/20261217232900_search_free_applicant_destinations.sql","utf8"));
  const readRevision = async () => (await db.query<{search_revision:string}>(
    "select search_revision from course_free_students where course_id=$1",[course])).rows[0].search_revision;
  const firstRevision = await readRevision();
  const keyword = (query: string, workspace = ws) => db.transaction(async tx => {
    await tx.exec("set local role service_role");
    return (await tx.query<SearchHit>("select * from search_private.student_roster_hits($1,$2,100)", [workspace,query])).rows.map(row=>row.source_id).sort();
  });
  const enrolled = (members: number[]) => members.map(n=>"enrollment:"+id(n)).sort();
  const paidAndPartial = enrolled([...paidIds,...partialIds]);
  const free = [1,2].map(n=>"free:"+course+":"+n);
  assert.deepEqual(await keyword("유료수강생"), paidAndPartial);
  assert.deepEqual(await keyword("표본강사 합성 수업 2기 유료 수강생 명단 보여줘"), paidAndPartial);
  assert.deepEqual(await keyword("유료결제자 합성 수업 2기"), paidAndPartial);
  assert.deepEqual(await keyword("부분환불자"), enrolled(partialIds));
  assert.deepEqual(await keyword("환불자"), enrolled([...partialIds,...refundIds]));
  assert.deepEqual(await keyword("합성 수업 무료수강생"), free);
  assert.deepEqual(await keyword("일반 명단 일반수강생"), enrolled([generalId]));
  assert.deepEqual(await keyword("표본강사 3기 유료수강생"), []);
  assert.deepEqual(await keyword("해당없는강의 유료수강생"), []);
  assert.deepEqual(await keyword(privateValues.studentName), []);
  assert.deepEqual(await keyword("유료수강생",otherWs), []);
  assert.deepEqual(batch.map(row => row.generation).sort(), initial.map(row => row.generation).sort());
  for (const row of batch) {
    assert.ok(row.body?.trim(), row.kind);
    assert.doesNotMatch(JSON.stringify([row.title, row.body]), sensitive);
  }
  const claimed = await db.transaction(async tx => {
    await tx.exec("set local role service_role");
    const byGeneration = new Map<string, {title: string; body: string}>();
    for (let attempt = 0; attempt <= batch.length + 2; attempt++) {
      const { rows } = await tx.query<WorkerInput>("select * from public.claim_search_source_v2($1,$2,3)", [ws,model]);
      if (!rows.length) break;
      const row = rows[0];
      assert.ok(!byGeneration.has(row.generation));
      byGeneration.set(row.generation, {title:row.title, body:row.body});
    }
    return byGeneration;
  });
  for (const row of batch) assert.deepEqual(claimed.get(row.generation), {title:row.title, body:row.body});
  assert.equal(await ready(), false);
  for (const row of initial) assert.equal(await save(row.generation, [[1,0,0]], model), true);
  assert.equal(await ready(), true);
  const hits = await match();
  const freePrefix = "free:" + course + ":";
  const enrollment = (n: number) => "enrollment:" + id(n);
  assert.deepEqual(hits.map(h => h.source_id).sort(), [freePrefix+"1", freePrefix+"2",
    ...[...paidIds, ...partialIds, ...refundIds, generalId].map(enrollment)].sort());
  for (const hit of hits) {
    assert.equal(hit.source_type, "student");
    if (hit.source_id.startsWith(freePrefix)) {
      const position = hit.source_id.slice(freePrefix.length);
      assert.equal(hit.url, "/services/course-operations/" + course + "/free-students?applicant=" + position + "&revision=" + firstRevision);
      assert.equal(hit.title, freeValues.username);
    } else {
      const rowId = hit.source_id.slice("enrollment:".length);
      const base = rowId === id(generalId) ? "/services/course-roster/" + generalJob : "/services/course-operations/students-settlements/" + course + "?tab=paid-students";
      assert.equal(hit.url, base + "#enrollment-" + rowId);
      const status = partialIds.some(n => id(n) === rowId) ? "부분환불자" : refundIds.some(n => id(n) === rowId) ? "환불자" : rowId === id(generalId) ? "수강생" : "결제자";
      assert.ok(hit.snippet.endsWith(status));
      assert.equal(hit.title, rowId === id(15) ? "표본환불실수강명" : privateValues.studentName);
    }
    assert.doesNotMatch(hit.url, sensitive);
  }
  const limited = await match(actor, ws, ["student"], 3);
  assert.equal(limited.length, 3);
  assert.equal(new Set(limited.map(h => h.source_id)).size, 3);
  assert.deepEqual(await match(actor, ws, ["student"], 3), limited);
  assert.deepEqual(await match(actor, ws, null), hits);
  assert.deepEqual(await match(actor, ws, ["course"]), []);
  assert.deepEqual(await match(outsider, ws), []);
  assert.deepEqual(await match(outsider, otherWs), []);
  await db.query("delete from workspace_members where user_id=$1", [actor]);
  assert.equal(await ready(), false);
  assert.deepEqual(await match(), []);
  await db.query("insert into workspace_members values ($1,$2,'viewer')", [ws, actor]);
  await db.query("update job_enrollments set normalized_values=normalized_values||$1::jsonb where id=$2", [{studentName:"새성명표본", email:"changed@example.invalid"},id(11)]);
  await db.query("update course_free_students set rows=$1 where course_id=$2", [JSON.stringify([{...freeValues,username:"새무료표본"},freeValues]),course]);
  assert.deepEqual(await contexts(), initial);
  const refreshed = await match();
  assert.equal(refreshed.find(row => row.source_id === enrollment(11))?.title, "새성명표본");
  assert.equal(refreshed.find(row => row.source_id === freePrefix+"1")?.title, "새무료표본");
  const currentRevision = await readRevision();
  assert.notEqual(currentRevision,firstRevision);
  assert.ok(refreshed.find(row => row.source_id === freePrefix+"1")?.url.endsWith("&revision="+currentRevision));
  await insert(22, {}, paidJob, 3);
  await db.query("update course_jobs set latest_version=3 where id=$1", [paidJob]);
  const switched = await contexts();
  for (const kind of ["student_partial", "student_refund"]) {
    assert.ok(!switched.some(row => row.kind === kind));
    assert.equal(await save(initial.find(row => row.kind === kind)!.generation, [[1,0,0]], model), false);
  }
  const currentPaid = switched.find(row => row.kind === "student_paid");
  assert.ok(currentPaid);
  await save(currentPaid.generation, [[1,0,0]], model);
  const switchedIds = (await match()).map(h => h.source_id);
  assert.ok(switchedIds.includes(enrollment(22)));
  assert.ok(!switchedIds.some(source => [...paidIds,...partialIds,...refundIds,21].map(enrollment).includes(source)));
  await db.query("update course_free_students set rows='[]' where course_id=$1", [course]);
  assert.ok(!(await contexts()).some(row => row.kind === "student_free"));
  assert.equal(await save(initial.find(row => row.kind === "student_free")!.generation, [[1,0,0]], model), false);
  await db.query("update course_free_students set rows=$1 where course_id=$2", [JSON.stringify([freeValues]),course]);
  const replacement = (await contexts()).find(row => row.kind === "student_free");
  assert.ok(replacement);
  await db.query("delete from search_private.semantic_sources where generation=$1", [replacement.generation]);
  await db.exec("select * from search_private.reconcile_semantic_sources()");
  const repaired = (await contexts()).find(row => row.kind === "student_free");
  assert.ok(repaired && repaired.generation !== replacement.generation);
  assert.equal(await save(replacement.generation, [[1,0,0]], model), false);
  assert.equal(await save(repaired.generation, [[1,0,0]], model), true);
  await db.query("update courses set workspace_id=$1 where id=$2", [otherWs,course]);
  assert.ok(!(await match()).some(h => h.source_id.startsWith(freePrefix) || h.source_id === enrollment(22)));
  assert.equal(await save(repaired.generation, [[1,0,0]], model), false);
  const moved = (await contexts(otherWs)).find(row => row.kind === "student_free");
  assert.ok(moved && moved.generation !== repaired.generation);
  assert.equal(await save(moved.generation, [[1,0,0]], model), true);
  assert.deepEqual((await match(outsider,otherWs)).map(h => h.source_id), [freePrefix+"1"]);
}
