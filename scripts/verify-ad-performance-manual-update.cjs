/* eslint-disable @typescript-eslint/no-require-imports -- Run the production route against local provider responses. */
const assert = require("node:assert/strict");
const { build } = require("esbuild");
const writeXlsx = require("write-excel-file/node").default;
const dashboardId = "11111111-1111-4111-8111-111111111111";
const actor = "22222222-2222-4222-8222-222222222222";
const colleague = "22222222-2222-4222-8222-222222222223";
const workspace = "33333333-3333-4333-8333-333333333333";
const courseId = "44444444-4444-4444-8444-444444444444";
const spreadsheetId = "abcdefghijklmn";
const courseUrl = "https://www.bizupclass.com/free-courses/" + courseId;
const sheetUrl = "https://docs.google.com/spreadsheets/d/" + spreadsheetId + "/edit";
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:65532";
process.env.SUPABASE_SERVICE_ROLE_KEY = "local-test-key";
process.env.SYSTEMNOVA_ADMIN_ID = "fixture";
process.env.SYSTEMNOVA_ADMIN_PASSWORD = "fixture";

async function verify() {
  const calls = { creative: 0, rosterWrites: 0, sheetWrites: 0, sheet304: 0, applicant304: 0, selected: 0 };
  let userId = actor, scope = workspace, roster, cached, source = 7, student = "A", validators = true;
  let dbVersion = 3, startDate = "2026-10-01";
  const workbook = n => writeXlsx([["일자","광고비"], ["","합계"], ["2026-10-01",n]], { sheet: "광고" }).toBuffer();
  const files = { 7: await workbook(7), 8: await workbook(8) };
  const state = () => ({ spreadsheet_url: sheetUrl, spreadsheet_id: spreadsheetId, sheet_name: "광고",
    source_rows: [["일자","광고비"], ["","합계"], ["2026-10-01","1"]], tracking_file_name: null, tracking_data: null,
    manual_inputs: {}, version: dbVersion, updated_at: "2026-10-01T00:00:00Z" });
  global.__manualFixture = { user: () => ({ id: userId }), membership: () => ({ workspace_id: scope }), creative: () => { calls.creative++; } };
  const fixtureModules = {
    "server-only": "", "next/cache": "export function revalidateTag(){}; export const unstable_cache=f=>f",
    "@/lib/supabase/server": "export async function createClient(){return {}}",
    "@/lib/supabase/auth": "export const getAuthenticatedUser=global.__manualFixture.user",
    "@/lib/course-operations/server": "export const requireCourseOperationsUser=global.__manualFixture.user, requireCourseOperationsMembership=global.__manualFixture.membership",
    "@/lib/ad-creative/refresh": "export const refreshCreativeData=global.__manualFixture.creative",
  };
  const bundle = await build({ entryPoints: ["src/app/api/ad-performance/[dashboardId]/update/route.ts"],
    bundle: true, write: false, platform: "node", format: "cjs", packages: "external", plugins: [{ name: "services", setup(plugin) {
      plugin.onResolve({ filter: /.*/ }, args => Object.hasOwn(fixtureModules, args.path) ? { path: args.path, namespace: "fixture" } : undefined);
      plugin.onLoad({ filter: /.*/, namespace: "fixture" }, args => ({ contents: fixtureModules[args.path] }));
    } }] });
  const route = { exports: {} };
  new Function("module","exports","require", bundle.outputFiles[0].text)(route, route.exports, require);

  global.fetch = async (input, options) => {
    const req = new Request(input, options);
    const url = new URL(req.url);
    if (url.hostname === "docs.google.com") {
      if (url.pathname.endsWith("/htmlview")) return new Response('items.push({name: "광고", pageUrl: "https:\\/\\/test", gid: "29",initialSheet:true});');
      assert.equal(url.search, "?format=xlsx&gid=29");
      calls.selected++;
      const tag = '"' + source + '"';
      if (validators && req.headers.get("if-none-match") === tag) { calls.sheet304++; return new Response(null, { status: 304 }); }
      return new Response(files[source], { headers: validators ? { etag: tag } : {} });
    }
    if (url.hostname === "admin.systemnova.co.kr") {
      if (url.pathname === "/api/login") return new Response("", { headers: { "set-cookie": "AdminSession=fixture; Path=/" } });
      assert.equal(url.pathname, "/free-courses/" + courseId + "/apply");
      const tag = '"' + student + '"';
      if (validators && req.headers.get("if-none-match") === tag) { calls.applicant304++; return new Response(null, { status: 304 }); }
      return new Response(JSON.stringify({ data: [{ username: student, appliedAt: "2026-10-01T00:00:00Z" }] }), { headers: validators ? { etag: tag } : {} });
    }
    assert.equal(url.hostname, "127.0.0.1");
    const table = url.pathname.split("/").at(-1);
    const body = req.body ? await req.json() : {};
    const one = req.headers.get("accept")?.includes("vnd.pgrst.object");
    const record = row => Response.json(one ? row : (row ? [row] : []));
    const eq = key => url.searchParams.get(key)?.slice(3);
    if (table === "ad_performance_dashboards") return record(scope === workspace ? { id: dashboardId, workspace_id: workspace, course_id: courseId, start_date: startDate, service_scope: "bizup", courses: { status: "ongoing" } } : null);
    if (table === "courses") return record({ id: courseId, workspace_id: workspace, landing_page_link: courseUrl });
    if (table === "workspace_members") return record({ user_id: userId });
    if (table === "ad_performance_sheet_states") return record(state());
    if (table === "ad_performance_manual_previews") {
      if (req.method === "POST") { cached = structuredClone(body); return new Response(null, { status: 201 }); }
      if (req.method === "DELETE") return new Response(null, { status: 204 });
      return record(cached && eq("actor_id") === cached.actor_id && eq("workspace_id") === cached.workspace_id && eq("dashboard_id") === cached.dashboard_id
        && eq("fingerprint") === cached.fingerprint && cached.expires_at > new Date().toISOString() ? cached : null);
    }
    if (table === "course_free_students") {
      if (req.method === "GET") return record(roster);
      if (req.method === "PATCH") assert.equal(eq("updated_at"), roster.updated_at);
      calls.rosterWrites++; roster = body; return record({ course_id: courseId });
    }
    if (table === "save_ad_performance_manual_update") {
      assert.equal(body.p_workspace_id, workspace); assert.equal(body.p_course_id, courseId);
      assert.equal(body.p_expected_version, dbVersion);
      assert.equal(body.p_roster_version, roster.updated_at); assert.equal(body.p_landing_url, courseUrl);
      assert.equal(body.p_source_rows[2][1], String(source)); calls.sheetWrites++;
      return Response.json(++dbVersion);
    }
    throw new Error("Unexpected fixture path " + table);
  };
  const update = async (prev) => {
    const data = prev ? { action: "confirm", version: prev.version, fingerprint: prev.fingerprint } : { action: "preview" };
    const response = await route.exports.POST(new Request("http://localhost/update", { method: "POST", body: JSON.stringify(data) }), { params: Promise.resolve({ dashboardId }) });
    return { status: response.status, ...(await response.json()) };
  };
  let first = await update();
  assert.equal(first.status, 200, first.message);
  let saved = await update(first.preview);
  assert.equal(saved.status, 200, saved.message); assert.ok(saved.saved);
  assert.deepEqual([calls.sheet304, calls.applicant304, calls.creative, calls.rosterWrites, calls.sheetWrites], [1,1,1,1,1]);

  validators = false;
  first = await update(); source = 8;
  let stale = await update(first.preview);
  assert.equal(stale.status, 409, stale.message); assert.notEqual(stale.preview.fingerprint, first.preview.fingerprint);
  first = stale; student = "B"; stale = await update(first.preview);
  assert.equal(stale.status, 409, stale.message); assert.notEqual(stale.preview.fingerprint, first.preview.fingerprint);
  saved = await update(stale.preview);
  assert.equal(saved.status, 200, saved.message); assert.equal(calls.sheetWrites, 2);

  first = await update(); dbVersion++;
  stale = await update(first.preview);
  assert.equal(stale.status, 409, stale.message);
  userId = colleague;
  assert.equal((await update(stale.preview)).status, 409);
  userId = actor; first = await update(); cached.expires_at = new Date(0).toISOString();
  assert.equal((await update(first.preview)).status, 409); assert.equal(calls.sheetWrites, 2);
  validators = true; first = await update(); startDate = "2025-10-01";
  const sheetChecks = calls.sheet304;
  assert.equal((await update(first.preview)).status, 409);
  assert.equal(calls.sheet304, sheetChecks, "a changed start date must rebuild its rows even if the remote sheet did not change");
  scope = colleague; assert.equal((await update()).status, 404);
  console.log("Manual update route passed: selected sheet, both conditional sources, changed sheet and applicants without validators, version, expiry, actor/workspace isolation.");
}

verify().catch(error => { console.error(error); process.exitCode = 1; });
