import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const workspace = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const active = "00000000-0000-4000-8000-000000000101";
const complete = "00000000-0000-4000-8000-000000000102";
const empty = "00000000-0000-4000-8000-000000000103";
const unrelated = "00000000-0000-4000-8000-000000000104";
const activeDashboard = "00000000-0000-4000-8000-000000000201";
const completeDashboard = "00000000-0000-4000-8000-000000000202";

test("상태별 운영 집계는 열린 강의의 WBS·광고·단톡방만 읽고 다른 워크스페이스를 제외한다", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create table courses(id uuid primary key, workspace_id uuid, status text);
      create table course_free_students(course_id uuid primary key, applicant_count integer);
      create table course_wbs(course_id uuid primary key, workspace_id uuid, items jsonb);
      create table ad_performance_dashboards(id uuid primary key, workspace_id uuid, course_id uuid, service_scope text, unique(workspace_id,course_id));
      create table ad_performance_dashboard_metrics(
        dashboard_id uuid, metric_date date, google_spend bigint, google_ad_leads bigint,
        meta_spend bigint, meta_ad_leads bigint, chat_room_members bigint, primary key(dashboard_id,metric_date));
    `);
    await db.exec(await readFile("supabase/migrations/20261129181913_course_operations_status_groups.sql", "utf8"));
    await db.query("insert into courses values ($1,$5,'ongoing'),($2,$5,'completed'),($3,$5,'ongoing'),($4,$6,'ongoing')",
      [active, complete, empty, unrelated, workspace, other]);
    await db.query("insert into course_free_students values ($1,0),($2,15)", [active, complete]);
    await db.query("insert into ad_performance_dashboards values ($1,$3,$4,'bizup'),($2,$3,$5,'bizup')",
      [activeDashboard, completeDashboard, workspace, active, complete]);
    await db.query(`insert into ad_performance_dashboard_metrics values
      ($1,'2026-11-20',50,2,10,0,7),($1,'2026-11-21',1,0,2,0,0),($1,'2026-11-22',0,0,3,0,null),
      ($2,'2026-11-22',1000,100,40,10,3000000000)`, [activeDashboard, completeDashboard]);
    const tasks = [
      { completed: false, dueDate: "2026-11-01" }, { completed: false, startDate: "2026-11-23" },
      { completed: false, dueDate: "2026-11-24" }, { completed: true, dueDate: "2026-11-01" },
    ];
    // A scalar throws if the planner expands WBS items outside the selected scope.
    await db.query("insert into course_wbs values ($1,$4,$6::jsonb),($2,$4,'false'),($3,$5,'false')",
      [active, complete, unrelated, workspace, other, JSON.stringify(tasks)]);
    const counts = () => db.query<{ status: string; course_count: number }>("select * from course_operations_status_counts($1) order by status", [workspace]);
    assert.deepEqual((await counts()).rows, [{ status: "completed", course_count: 1 }, { status: "ongoing", course_count: 2 }]);
    const activity = (status: string) => db.query<{ course_id: string; chat_room_members: number | null; google_ad_lead_cost: string | null }>(
      "select * from course_operations_list_activity($1,$2,'2026-11-24') order by course_id", [workspace, status]);
    const noMetrics = {
      course_id: empty, wbs_total_item_count: 0, wbs_overdue_item_count: 0, google_ad_lead_cost: null, meta_ad_lead_cost: null,
      ad_performance_dashboard_id: null, ad_leads: "0", chat_room_members: null, free_applicant_count: null,
    };
    const ongoing = await activity("ongoing");
    assert.equal(ongoing.rows.length, 2);
    assert.deepEqual(ongoing.rows[1], noMetrics);
    assert.deepEqual({ ...ongoing.rows[0], google_ad_lead_cost: Number(ongoing.rows[0].google_ad_lead_cost) }, {
      course_id: active, wbs_total_item_count: 4, wbs_overdue_item_count: 2, google_ad_lead_cost: 25.5, meta_ad_lead_cost: null,
      ad_performance_dashboard_id: activeDashboard, ad_leads: "2", chat_room_members: 0, free_applicant_count: 0,
    });
    await db.query("update course_wbs set items='[]' where course_id=$1", [complete]);
    assert.equal((await activity("completed")).rows[0].chat_room_members, 3000000000);
    await db.query("update courses set status='canceled' where id=$1", [active]);
    assert.deepEqual((await activity("ongoing")).rows, [noMetrics]);
    assert.equal((await activity("canceled")).rows[0].course_id, active);
    assert.deepEqual((await counts()).rows.map(row => row.status), ["canceled", "completed", "ongoing"]);
    assert.equal((await activity("on_hold")).rows.length, 0);
    for (const signature of ["course_operations_status_counts(uuid)", "course_operations_list_activity(uuid,text,date)"]) {
      const { rows } = await db.query(`select has_function_privilege('service_role',$1,'execute') as service,
        has_function_privilege('anon',$1,'execute') as anon, has_function_privilege('authenticated',$1,'execute') as member`, [signature]);
      assert.deepEqual(rows, [{ service: true, anon: false, member: false }]);
    }
  } finally {
    await db.close();
  }
});
