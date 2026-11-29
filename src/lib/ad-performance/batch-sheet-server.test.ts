import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import writeXlsxFile from "write-excel-file/node";
import { loadBatchSheet, prepareBatchSheets } from "./batch-sheet-server";
import { normalizeAdPerformanceSourceRows } from "./sheet-workspace";

test("a manual batch shares one workbook across authorized courses, and expires independently per click", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const owner = { actorId: randomUUID(), workspaceId: randomUUID() };
  const first = { courseId: randomUUID(), dashboardId: randomUUID(), spreadsheetId: "fixture_workbook", sheetName: "강의 A" };
  const second = { ...first, courseId: randomUUID(), dashboardId: randomUUID(), sheetName: "강의 B" };
  const single = { ...first, courseId: randomUUID(), dashboardId: randomUUID(), spreadsheetId: "another_workbook" };
  const sheets = [first, second].map(source => ({ sheet: source.sheetName, data: [[{ value: source.sheetName }]] }));
  const xlsx = new Uint8Array(await writeXlsxFile(sheets).toBuffer());
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key); create table workspaces(id uuid primary key);`);
  await db.query("insert into workspaces values ($1)", [owner.workspaceId]);
  await db.query("insert into auth.users values ($1)", [owner.actorId]);
  const file = (await readdir("supabase/migrations")).find(name => name.endsWith("_ad_performance_batch_sheets.sql"));
  assert.ok(file);
  await db.exec(await readFile(`supabase/migrations/${file}`, "utf8"));
  const access = await db.query<{ readable: boolean; callable: boolean }>(`select
    has_table_privilege('authenticated','public.ad_performance_batch_sheets','select') as readable,
    has_function_privilege('anon','public.read_ad_performance_batch_sheet(uuid,uuid,uuid,uuid,uuid,text,text)','execute') as callable`);
  assert.deepEqual(access.rows, [{ readable: false, callable: false }]);
  await db.exec("set role service_role");
  const fixtureUrl = "https://batch-fixture.supabase.co";
  const env = { NEXT_PUBLIC_SUPABASE_URL: fixtureUrl, SUPABASE_SERVICE_ROLE_KEY: "local-fixture" };
  const before = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  let downloads = 0;
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.origin === "https://docs.google.com") {
      assert.equal(url.searchParams.get("format"), "xlsx");
      downloads++;
      return new Response(xlsx);
    }
    assert.equal(url.origin, fixtureUrl);
    if (url.pathname.endsWith("/rpc/read_ad_performance_batch_sheet")) {
      const p = await request.json();
      const result = await db.query<{ sheet: unknown }>("select public.read_ad_performance_batch_sheet($1,$2,$3,$4,$5,$6,$7) as sheet",
        [p.p_batch_id, p.p_workspace_id, p.p_actor_id, p.p_dashboard_id, p.p_course_id, p.p_spreadsheet_id, p.p_sheet_name]);
      return Response.json(result.rows[0].sheet);
    }
    assert.equal(url.pathname, "/rest/v1/ad_performance_batch_sheets");
    if (request.method === "DELETE") {
      await db.query("delete from ad_performance_batch_sheets where expires_at < $1", [url.searchParams.get("expires_at")!.slice(3)]);
      return new Response(null, { status: 204 });
    }
    if (request.method === "POST") {
      for (const row of await request.json()) {
        await db.query("insert into ad_performance_batch_sheets(id,workspace_id,actor_id,spreadsheet_id,targets) values ($1,$2,$3,$4,$5)",
          [row.id,row.workspace_id,row.actor_id,row.spreadsheet_id,JSON.stringify(row.targets)]);
      }
      return new Response(null, { status: 201 });
    }
    assert.equal(request.method, "PATCH");
    const data = await request.json();
    const result = await db.query("update ad_performance_batch_sheets set sheet_rows=$1 where id=$2 and sheet_rows is null returning id",
      [JSON.stringify(data.sheet_rows), url.searchParams.get("id")!.slice(3)]);
    return Response.json(result.rows);
  });
  const plans = await prepareBatchSheets(owner, [first, second, single]);
  const batch = plans.get(first.dashboardId)!;
  assert.ok(batch);
  assert.equal(batch, plans.get(second.dashboardId));
  assert.equal(plans.has(single.dashboardId), false);
  assert.deepEqual(await loadBatchSheet(batch, { ...first, ...owner }), normalizeAdPerformanceSourceRows([[first.sheetName]]));
  assert.deepEqual(await loadBatchSheet(batch, { ...second, ...owner }), normalizeAdPerformanceSourceRows([[second.sheetName]]));
  assert.equal(downloads, 1);
  for (const mismatch of [{ actorId: randomUUID() }, { workspaceId: randomUUID() }, { courseId: randomUUID() },
    { dashboardId: randomUUID() }, { sheetName: second.sheetName }, { spreadsheetId: single.spreadsheetId }]) {
    assert.equal(await loadBatchSheet(batch, { ...first, ...owner, ...mismatch }), null);
  }
  await db.exec("reset role; update ad_performance_batch_sheets set expires_at = now() - interval '1 minute'; set role service_role;");
  assert.equal(await loadBatchSheet(batch, { ...first, ...owner }), null);
  const again = await prepareBatchSheets(owner, [first, second]);
  assert.notEqual(again.get(first.dashboardId), batch);
  assert.deepEqual(await loadBatchSheet(again.get(first.dashboardId)!, { ...first, ...owner }), normalizeAdPerformanceSourceRows([[first.sheetName]]));
  assert.equal(downloads, 2);
});
