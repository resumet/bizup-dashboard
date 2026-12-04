import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("월별 보관함은 기존 원본을 이관하고 강의 간 재사용·교체 시점과 정산 이력을 보존한다", async () => {
  const db = new PGlite();
  try {
    const baseline = await readFile("supabase/migrations/202609290002_production_baseline.sql", "utf8");
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema storage; create table storage.objects(bucket_id text, name text);
      create table workspaces(id uuid primary key);`);
    for (const table of ["course_settlement_projects", "course_settlement_uploads", "course_settlement_versions"]) {
      const start = baseline.indexOf(`CREATE TABLE "public"."${table}" (`);
      assert.ok(start >= 0);
      await db.exec(baseline.slice(start, baseline.indexOf(");", start) + 2));
    }
    await db.exec("alter table course_settlement_uploads add unique(settlement_id,source_type,checksum_sha256)");
    const workspace = randomUUID(), otherWorkspace = randomUUID(), actor = randomUUID();
    const a = randomUUID(), b = randomUUID(), c = randomUUID();
    await db.query("insert into workspaces values ($1),($2)", [workspace, otherWorkspace]);
    for (const [project, ws] of [[a,workspace],[b,workspace],[c,otherWorkspace]]) {
      await db.query("insert into course_settlement_projects(id,workspace_id,course_id,name,created_by) values($1,$2,$1,'강의',$3)", [project,ws,actor]);
    }
    const month = { fileName: "원본.xlsx", periodLabel: "2026년 10월", periodYear: 2026, periodMonth: 10 };
    const path = `${workspace}/legacy/original.xlsx`;
    await db.query("insert into storage.objects values ('course-settlement-files',$1)", [path]);
    await db.query(`insert into course_settlement_uploads(settlement_id,source_type,original_filename,checksum_sha256,row_count,
      uploaded_by,storage_path,analysis_snapshot,rows) values ($1,'workbook','원본.xlsx','first',1,$2,$3,$4,'[]')`,
      [a,actor,path,JSON.stringify(month)]);
    await db.exec(await readFile("supabase/migrations/20261204081933_monthly_settlement_workbook_library.sql", "utf8"));
    const library = async () => (await db.query<{ original_filename: string; version_id: string }>(
      "select original_filename,version_id from settlement_monthly_workbooks where workspace_id=$1 order by period", [workspace])).rows;
    const first = (await library())[0];
    assert.equal(first.original_filename, month.fileName);
    const file = { period: "2026-10", analysisIndex: 0, rowCount: 1, path, checksum: "first", libraryVersion: first.version_id };
    const save = (project: string, ws: string, revision: number, files: object[], months: object[], removed: string[] = []) =>
      db.query("select latest_version from save_settlement_workbooks($1,$2,$3,$4,$5,$6,$7,'테스트')",
        [ws,project,actor,revision,removed,JSON.stringify(files),months.length ? JSON.stringify({ monthlyAnalyses: months, allMatched: true }) : null]);
    await save(b,workspace,0,[file],[month]);
    await assert.rejects(save(c,otherWorkspace,0,[file],[month]), /WORKBOOK_CHANGED/);
    const active = async (project: string) => (await db.query<{ id: string; original_filename: string }>(
      "select id,original_filename from course_settlement_uploads where settlement_id=$1 and is_active", [project])).rows;
    const revised = { ...month, fileName: "수정.xlsx" };
    const replacement = { ...file, checksum: "second", libraryVersion: null, path: `${workspace}/monthly/second.xlsx` };
    await save(a,workspace,0,[replacement],[revised],[(await active(a))[0].id]);
    const latest = await library();
    assert.equal(latest.length, 1);
    assert.notEqual(latest[0].version_id, first.version_id);
    assert.equal(latest[0].original_filename, revised.fileName);
    const bOld = (await active(b))[0];
    assert.equal(bOld.original_filename, month.fileName);
    await assert.rejects(save(b,workspace,1,[file],[month],[bOld.id]), /WORKBOOK_CHANGED/);
    assert.deepEqual(await active(b), [bOld]);
    await save(b,workspace,1,[{ ...replacement, libraryVersion: latest[0].version_id }],[revised],[bOld.id]);
    const bNew = await active(b);
    assert.deepEqual(bNew.map(row => row.original_filename), [revised.fileName]);
    await assert.rejects(save(b,workspace,1,[],[],[bNew[0].id]), /SETTLEMENT_CHANGED/);
    await save(b,workspace,2,[],[],[bNew[0].id]);
    assert.deepEqual(await active(b), []);
    assert.deepEqual(await library(), latest);
    assert.equal((await db.query("select 1 from course_settlement_versions where settlement_id=$1",[b])).rows.length, 3);
  } finally { await db.close(); }
});
