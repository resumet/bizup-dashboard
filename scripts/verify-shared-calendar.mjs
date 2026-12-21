import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import nextEnv from "@next/env";
import { PGlite } from "@electric-sql/pglite";

// Real production-build UI/API with a local Postgres/RLS fixture. No production
// data, Auth accounts, emails, or passwords are created or modified.
nextEnv.loadEnvConfig(process.cwd());
const upstream = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin;
const arg = process.argv.indexOf("--playwright-module");
const modulePath = arg < 0 ? createRequire(import.meta.url).resolve("playwright") : process.argv[arg + 1];
const executableArg = process.argv.indexOf("--browser-executable");
const { chromium } = await import(pathToFileURL(modulePath).href);
const workspace = "00000000-0000-4000-8000-000000000001";
const courseId = "00000000-0000-4000-8000-000000000021";
const users = [
  { id: "00000000-0000-4000-8000-000000000011", email: "calendar-user@example.invalid", accessRole: "user" },
  { id: "00000000-0000-4000-8000-000000000012", email: "calendar-colleague@example.invalid", accessRole: "user" },
  { id: "00000000-0000-4000-8000-000000000013", email: "resumet@gmail.com", accessRole: "admin" },
  ...["이지선", "윤지혜", "맹예진", "채문기"].map((name, index) => ({ id: `00000000-0000-4000-8000-${String(index + 14).padStart(12, "0")}`, email: `calendar-participant${index}@example.invalid`, accessRole: "user", displayName: name })),
].map((user, index) => ({ ...user, role: "authenticated", aud: "authenticated", app_metadata: {}, user_metadata: { display_name: user.displayName ?? ["검증 사용자", "검증 동료", "검증 관리자"][index] }, created_at: "2026-10-08T00:00:00Z", email_confirmed_at: "2026-10-08T00:00:00Z" }));
const course = { id: courseId, workspace_id: workspace, name: "캘린더 검증 강의", instructor_name: "검증 강사", cohort: "1기", free_webinar_at: "2026-10-20T10:00:00Z", starts_at: "2026-10-25T10:00:00Z", required_tasks: [], custom_links: [], updated_at: "2026-10-08T00:00:00Z" };
const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table auth.users(id uuid primary key, email text, raw_app_meta_data jsonb default '{}', raw_user_meta_data jsonb default '{}', created_at timestamptz default now(), banned_until timestamptz, email_confirmed_at timestamptz default now());
  create table public.workspaces(id uuid primary key);
  create table public.workspace_members(workspace_id uuid, user_id uuid, role text);
  create table public.courses(id uuid primary key, workspace_id uuid, name text, instructor_name text, cohort text, status text default 'ongoing', free_webinar_at timestamptz);
  create table public.external_marketing_projects(dashboard_id uuid primary key, workspace_id uuid, course_name text, instructor_name text, cohort text, webinar_date date);
  create function public.personnel_access(p_workspace_id uuid, p_user_id uuid) returns boolean language sql stable as $$
    select exists(select 1 from public.workspace_members where workspace_id=p_workspace_id and user_id=p_user_id)
  $$;
  create function public.personnel_directory(p_workspace_id uuid) returns jsonb language sql stable as $$
    select coalesce(jsonb_agg(jsonb_build_object('user_id',u.id,'name',u.raw_user_meta_data->>'display_name','active',true)), '[]'::jsonb)
    from public.workspace_members m join auth.users u on u.id=m.user_id where m.workspace_id=p_workspace_id
  $$;
  create function public.is_workspace_member(w uuid) returns boolean language sql stable as $$ select exists(select 1 from public.workspace_members where workspace_id=w and user_id=auth.uid()) $$;
  grant usage on schema auth to authenticated;
  grant select on courses to authenticated;
  insert into workspaces values ('${workspace}');
  insert into courses(id, workspace_id) values ('${courseId}', '${workspace}');
`);
for (const user of users) {
  await db.query("insert into auth.users(id,email,raw_user_meta_data) values ($1,$2,$3)", [user.id, user.email, JSON.stringify(user.user_metadata)]);
  await db.query("insert into workspace_members values ($1,$2,$3)", [workspace, user.id, user.accessRole]);
}
await db.exec(await readFile("supabase/migrations/20261008090358_shared_calendar.sql", "utf8"));
await db.exec(await readFile("supabase/migrations/20261008100344_shared_calendar_participants.sql", "utf8"));
await db.exec(await readFile("supabase/migrations/20261008102522_shared_calendar_location_bulk_import.sql", "utf8"));
await db.exec(await readFile("supabase/migrations/20261119025534_shared_calendar_meeting_type_colors.sql", "utf8"));
await db.exec(await readFile("supabase/migrations_archive/20260929/202609210002_hr_leave_management.sql", "utf8"));
const syncMigration = (await readdir("supabase/migrations")).find((name) => name.endsWith("_shared_calendar_change_feed.sql"));
assert.ok(syncMigration, "calendar changes migration must be present");
await db.exec(await readFile(join("supabase/migrations", syncMigration), "utf8"));
for (const [userId, date, unit, status] of [
  [users[1].id, "2026-10-12", "full", "approved"],
  [users[3].id, "2026-10-15", "am", "approved"],
  [users[4].id, "2026-10-16", "pm", "approved"],
  [users[1].id, "2026-10-13", "am", "pending"],
  [users[1].id, "2026-10-14", "pm", "rejected"],
  [users[1].id, "2026-10-17", "full", "cancelled"],
]) await db.query("insert into hr_leave_requests(workspace_id,user_id,leave_date,unit,status,reason,review_note) values($1,$2,$3,$4,$5,'private calendar fixture reason','private calendar fixture review')", [workspace, userId, date, unit, status]);

function session(user) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ sub: user.id, aud: "authenticated", exp: now + 3600, iat: now })).toString("base64url");
  const signature = createHmac("sha256", "local-calendar-test-signing-key").update(`${header}.${payload}`).digest("base64url");
  return { access_token: `${header}.${payload}.${signature}`, refresh_token: "local-calendar-refresh-token", expires_in: 3600, token_type: "bearer", user };
}
function requestUser(request) {
  try { return users.find((user) => user.id === JSON.parse(Buffer.from(String(request.headers.authorization).split(".")[1], "base64url").toString()).sub); }
  catch { return undefined; }
}

let serial = Promise.resolve();
function exclusive(callback) {
  const result = serial.then(callback);
  serial = result.catch(() => {});
  return result;
}
let outage = false;
let participantOutage = false;
let leaveOutage = false;
let personnelAllowed = true;
let failAfterBulkCommit = false;
let eventReads = 0;
const editorFixture = process.argv.includes("--editor-hosts")
  ? (await import("./fixtures/editor-hosts.mjs")).createEditorFixture(course)
  : null;
const fixture = createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  const chunks = []; for await (const chunk of request) chunks.push(chunk);
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
  const send = (status, value) => { response.writeHead(status, { "Content-Type": "application/json" }); response.end(value === undefined ? undefined : JSON.stringify(value)); };
  const user = requestUser(request);
  if (url.pathname === "/auth/v1/token") return send(200, session(users.find((item) => item.email === body.email) ?? users[0]));
  if (url.pathname === "/auth/v1/logout") return send(204);
  if (url.pathname === "/auth/v1/user") return user ? send(200, user) : send(401, { message: "Missing fixture session" });
  if (url.pathname === "/auth/v1/admin/users") return participantOutage ? send(503, { message: "Fixture participant outage" }) : send(200, { users, aud: "authenticated" });
  if (!url.pathname.startsWith("/rest/v1/")) return send(404, { code: "fixture_endpoint_missing" });
  const table = url.pathname.split("/").at(-1);
  if (url.pathname === "/rest/v1/rpc/shared_calendar_changes") {
    assert.equal(body.p_workspace_id, workspace);
    try {
      const result = await exclusive(async () => {
        await db.exec("reset role");
        return (await db.query("select public.shared_calendar_changes($1,$2,$3) as value",
          [body.p_workspace_id, body.p_after ?? null, body.p_viewer_id ?? null])).rows[0].value;
      });
      return send(200, result);
    } catch (error) { return send(500, { code: error.code, message: error.message }); }
  }
  if (table === "shared_calendar_events" && request.method === "GET") eventReads++;
  if (table === "personnel_access") {
    assert.equal(body.p_workspace_id, workspace);
    return send(200, personnelAllowed && users.some((item) => item.id === body.p_user_id));
  }
  if (table === "personnel_directory") return send(200, users.map((item) => ({ user_id: item.id, name: item.user_metadata.display_name, active: true })));
  if (url.pathname === "/rest/v1/rpc/shared_calendar_import") {
    try {
      const result = await exclusive(async () => {
        await db.exec("reset role");
        if (!user) throw Object.assign(new Error("Missing fixture session"), { code: "42501" });
        await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user.id]);
        await db.exec("set role authenticated");
        try { return (await db.query("select public.shared_calendar_import($1,$2,$3::jsonb,$4) as result", [body.p_workspace_id, body.p_request_id, JSON.stringify(body.p_events), body.p_create_types])).rows[0].result; }
        finally { await db.exec("reset role"); }
      });
      if (failAfterBulkCommit) { failAfterBulkCommit = false; return send(503, { code: "fixture_response_lost", message: "Response unavailable after commit" }); }
      return send(200, result);
    } catch (error) { return send(error.code === "42501" ? 403 : 400, { code: error.code, message: error.message }); }
  }
  if (table === "shared_calendar_events" && url.searchParams.get("select")?.includes("!meeting_type_id(")) {
    // PostgREST cannot use a single-column hint for this composite foreign key.
    return send(400, { code: "PGRST200", message: "Invalid composite relationship hint" });
  }
  const single = String(request.headers.accept).includes("vnd.pgrst.object");
  if (editorFixture?.respond(table, request.method, body, single, send)) return;
  if (table === "workspace_members") {
    const id = url.searchParams.get("user_id")?.replace(/^eq\./u, "");
    const member = users.find((item) => item.id === id);
    const rows = id ? (member ? [{ user_id: member.id, workspace_id: workspace, role: member.accessRole, workspaces: { is_primary: true } }] : []) : users.map((item) => ({ user_id: item.id, workspace_id: workspace, role: item.accessRole }));
    return send(200, single ? rows[0] ?? null : rows);
  }
  if (table === "courses") {
    const inRange = url.searchParams.getAll("free_webinar_at").every((value) => {
      const [operator, timestamp] = [value.slice(0, value.indexOf(".")), value.slice(value.indexOf(".") + 1)];
      return operator === "gte" ? Date.parse(course.free_webinar_at) >= Date.parse(timestamp) : operator === "lt" ? Date.parse(course.free_webinar_at) < Date.parse(timestamp) : true;
    });
    return send(200, single ? course : inRange ? [course] : []);
  }
  if (table === "hr_leave_requests" && leaveOutage) return send(503, { code: "fixture_leave_outage" });
  if (!["shared_calendar_events", "shared_calendar_meeting_types", "hr_leave_requests"].includes(table)) return send(200, single ? null : []);
  if (outage && request.method === "GET") return send(503, { code: "fixture_outage" });
  try {
    const rows = await exclusive(async () => {
      await db.exec("reset role");
      if (user) { await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user.id]); await db.exec("set role authenticated"); }
      const params = [];
      const clauses = [];
      for (const [key, value] of url.searchParams) {
        if (!["id", "workspace_id", "event_date", "meeting_type_id", "course_id", "version", "leave_date", "status", "user_id"].includes(key)) continue;
        const inList = /^in\.\((.+)\)$/u.exec(value);
        if (inList) { params.push(inList[1].split(",")); clauses.push(`${key} = any($${params.length}::uuid[])`); continue; }
        const match = /^(eq|gte|lte)\.(.+)$/u.exec(value); if (!match) continue;
        params.push(match[2]); clauses.push(`${key} ${({ eq: "=", gte: ">=", lte: "<=" })[match[1]]} $${params.length}`);
      }
      const where = clauses.length ? ` where ${clauses.join(" and ")}` : "";
      let result;
      if (request.method === "POST") {
        const keys = Object.keys(body);
        assert.ok(keys.every((key) => /^[a-z_]+$/u.test(key)));
        result = await db.query(`insert into ${table} (${keys.join(",")}) values (${keys.map((_, index) => `$${index + 1}`).join(",")}) returning *`, keys.map((key) => body[key]));
      } else if (request.method === "PATCH") {
        const keys = Object.keys(body);
        assert.ok(keys.every((key) => /^[a-z_]+$/u.test(key)));
        const assignments = keys.map((key, index) => `${key}=$${params.length + index + 1}`).join(",");
        result = await db.query(`update ${table} set ${assignments}${where} returning *`, [...params, ...keys.map((key) => body[key])]);
      } else if (request.method === "DELETE") result = await db.query(`delete from ${table}${where} returning *`, params);
      else result = await db.query(`select * from ${table}${where} order by ${table === "shared_calendar_events" ? "event_date,start_minutes,id" : table === "hr_leave_requests" ? "leave_date,id" : "created_at,name"} limit 500 offset ${Number(url.searchParams.get("offset") ?? 0)}`, params);
      await db.exec("reset role");
      for (const row of result.rows) {
        if (table === "hr_leave_requests" && row.leave_date instanceof Date) row.leave_date = row.leave_date.toISOString().slice(0, 10);
        if (table === "shared_calendar_events") {
          if (row.event_date instanceof Date) row.event_date = row.event_date.toISOString().slice(0, 10);
          row.meeting_type = (await db.query("select id,name,code,color from shared_calendar_meeting_types where id=$1", [row.meeting_type_id])).rows[0];
          row.course = row.course_id ? course : null;
        }
      }
      return result.rows;
    });
    return send(200, single ? rows[0] ?? null : rows);
  } catch (error) { return send(error.code === "42501" ? 403 : 400, { code: error.code, message: error.message }); }
});
await new Promise((resolve) => fixture.listen(0, "127.0.0.1", resolve));
const fixtureOrigin = `http://127.0.0.1:${fixture.address().port}`;
const probe = createServer(); await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
const appPort = probe.address().port; await new Promise((resolve) => probe.close(resolve));
const appOrigin = `http://127.0.0.1:${appPort}`;
const preload = fileURLToPath(new URL("./fixtures/invite-auth-fetch.mjs", import.meta.url));
const app = spawn(process.execPath, ["--import", pathToFileURL(preload).href, "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(appPort)], {
  windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  env: { ...process.env, PRIMARY_WORKSPACE_ID: workspace, INVITE_TEST_SUPABASE_ORIGIN: upstream, INVITE_TEST_FIXTURE_ORIGIN: fixtureOrigin },
});
let appOutput = "";
for (const stream of [app.stdout, app.stderr]) stream.on("data", (data) => { appOutput = (appOutput + data.toString()).slice(-6000); });
let browser;
let checks = 0;
const browserErrors = [];
const passed = (label) => { checks += 1; console.log(`PASS ${label}`); };

async function verifyIncrementalCalendar(login) {
  const reader = await login(users[0]);
  const writer = await login(users[1]);
  const { page } = reader;
  try {
    const calendarRequests = [];
    function isCalendarRead(request) {
      return request.method() === "GET" && new URL(request.url()).pathname === "/api/shared-calendar";
    }
    page.on("request", request => { if (isCalendarRead(request)) calendarRequests.push(new URL(request.url())); });
    await page.clock.install();
    await page.goto(`${appOrigin}/calendar?date=2026-10-15`, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "2026년 10월" }).waitFor();
    assert.equal(calendarRequests.length, 0, "the browser must reuse the server snapshot");
    const readsBefore = eventReads;
    async function nextSync(trigger) {
      const received = page.waitForResponse(response => isCalendarRead(response.request()));
      await trigger();
      const response = await received;
      assert.ok(new URL(response.url()).searchParams.has("since"));
      assert.equal(response.status(), 200);
      const body = await response.json();
      assert.equal(body.kind, "delta");
      return body;
    }
    const idle = await nextSync(() => page.clock.fastForward(31_000));
    assert.deepEqual(idle.events, []);
    assert.equal(eventReads, readsBefore, "unchanged cursor must avoid event queries");
    passed("initial calendar uses SSR; idle check returns no rows and performs no event query");

    const type = await exclusive(async () => {
      await db.exec("reset role");
      return (await db.query("select id from shared_calendar_meeting_types where workspace_id=$1 and code='weekly_meeting'", [workspace])).rows[0];
    });
    const draft = { title: "동기화 검증 미팅", eventDate: "2026-10-15", startMinutes: 600, durationMinutes: 60, meetingTypeId: type.id, courseId: null, notes: "" };
    const added = await writer.context.request.post(`${appOrigin}/api/shared-calendar`, { data: draft });
    assert.equal(added.status(), 201, await added.text());
    const { event } = await added.json();
    const focus = () => page.evaluate(() => window.dispatchEvent(new Event("focus")));
    assert.deepEqual((await nextSync(focus)).events.map(row => row.id), [event.id]);
    await page.getByRole("button", { name: draft.title + " 수정", exact: true }).waitFor();
    const edit = await writer.context.request.patch(`${appOrigin}/api/shared-calendar/${event.id}`, { data: { ...draft, title: "수정된 검증 미팅", version: event.version } });
    assert.equal(edit.status(), 200, await edit.text());
    const edited = (await edit.json()).event;
    assert.equal((await nextSync(focus)).events[0]?.title, edited.title);
    const changed = page.getByRole("button", { name: edited.title + " 수정", exact: true });
    await changed.waitFor();
    const removed = await writer.context.request.delete(`${appOrigin}/api/shared-calendar/${event.id}`, { data: { version: edited.version } });
    assert.equal(removed.status(), 200, await removed.text());
    assert.ok((await nextSync(focus)).removedEventIds.includes(event.id));
    await changed.waitFor({ state: "hidden" });
    assert.ok(calendarRequests.every(url => url.searchParams.has("since")));
    passed("another member's creation, edit and deletion arrive without reloading the full calendar");

    const nextMonth = page.waitForResponse(response => isCalendarRead(response.request()));
    await page.getByRole("button", { name: "다음 달" }).click();
    const snapshot = await nextMonth;
    assert.equal(snapshot.status(), 200);
    assert.equal(new URL(snapshot.url()).searchParams.has("since"), false);
    passed("a new month fetches its own snapshot");
  } finally { await reader.context.close(); await writer.context.close(); }
}

try {
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (app.exitCode !== null) throw new Error(`Next exited: ${appOutput}`);
    try { ready = (await fetch(`${appOrigin}/login`)).ok; } catch { /* Starting. */ }
    if (ready) break; await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.ok(ready);
  browser = await chromium.launch({ headless: true, ...(executableArg >= 0 ? { executablePath: process.argv[executableArg + 1] } : {}) });
  async function login(user, options = {}) {
    const context = await browser.newContext(options);
    await context.route(`${upstream}/**`, async (route) => {
      const req = route.request(); const url = new URL(req.url());
      const result = await fetch(new URL(url.pathname + url.search, fixtureOrigin), { method: req.method(), headers: req.headers(), body: req.postData() || undefined });
      await route.fulfill({ status: result.status, headers: { "Content-Type": "application/json" }, body: await result.text() });
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => browserErrors.push(error.message));
    await page.goto(`${appOrigin}/login`);
    await page.getByLabel("이메일", { exact: true }).fill(user.email);
    await page.getByLabel("비밀번호", { exact: true }).fill("LocalFixtureOnly!1");
    await page.getByRole("button", { name: "로그인", exact: true }).click(); await page.waitForURL(appOrigin + "/");
    return { page, context };
  }
  if (editorFixture) {
    await editorFixture.verify(await login(users[2], { viewport: { width: 1440, height: 900 } }), appOrigin);
    passed("Tiptap production editor hosts");
  } else if (process.argv.includes("--tiptap-only")) {
    const { verifyTiptap } = await import("./fixtures/tiptap-scenario.mjs");
    await verifyTiptap(await login(users[2], { viewport: { width: 1440, height: 900 } }), appOrigin);
    passed("Tiptap editor local browser scenarios");
  } else {
    await verifyIncrementalCalendar(login);
    if (!process.argv.includes("--sync-only")) await verifyExistingCalendar(login);
  }
  assert.deepEqual(browserErrors, []);
  console.log(`Local browser/API/SQL checks: ${checks} passed.`);
} catch (error) { console.error(appOutput); throw error; }
finally { await browser?.close(); app.kill(); await new Promise((resolve) => fixture.close(resolve)); await db.close(); }

async function verifyExistingCalendar(login) {
  assert.equal((await fetch(`${appOrigin}/api/shared-calendar?from=2026-10-01&to=2026-10-31`)).status, 401);
  assert.equal((await fetch(`${appOrigin}/api/shared-calendar/participants`)).status, 401);
  assert.equal((await fetch(`${appOrigin}/api/shared-calendar/${courseId}/move`, { method: "PATCH" })).status, 401);
  assert.equal((await fetch(`${appOrigin}/api/shared-calendar/bulk`, { method: "POST" })).status, 401);
  passed("unauthenticated calendar API returns 401");
  const { page, context } = await login(users[0], { permissions: ["clipboard-read", "clipboard-write"] });
  await page.getByRole("link", { name: /공용캘린더/u }).click();
  await page.getByRole("heading", { name: "공용캘린더", exact: true }).waitFor();
  await page.getByRole("button", { name: "일정 등록", exact: true }).click();
  let dialog = page.getByRole("dialog");
  await dialog.waitFor();
  assert.equal(await dialog.getByRole("link", { name: "내 Google 캘린더로 보내기", exact: true }).count(), 0);
  assert.equal(await dialog.getByLabel("시작시간", { exact: true }).locator("option").count(), 27);
  assert.equal(await dialog.getByLabel("소요시간", { exact: true }).locator("option").count(), 48);
  passed("dashboard card opens calendar with 08:00–21:00 starts and half-hour durations");
  await dialog.getByRole("button", { name: "취소", exact: true }).click();
  const dateCell = page.locator("[data-calendar-date]").nth(10);
  const createdDate = await dateCell.getAttribute("data-calendar-date");
  await dateCell.getByRole("button").click();
  assert.equal(await page.getByRole("dialog").count(), 0);
  await dateCell.getByRole("button").dblclick();
  dialog = page.getByRole("dialog"); await dialog.waitFor();
  assert.equal(await dialog.getByLabel("날짜", { exact: true }).inputValue(), createdDate);
  assert.equal(await dialog.getByLabel("소요시간", { exact: true }).inputValue(), "60");
  await dialog.getByLabel("일정 제목", { exact: true }).fill("11시 검증 미팅");
  assert.equal(await dialog.getByLabel("시작시간", { exact: true }).inputValue(), "660");
  await dialog.getByLabel("일정 제목", { exact: true }).fill("오후 2시 반 리허설");
  assert.equal(await dialog.getByLabel("시작시간", { exact: true }).inputValue(), "870");
  passed("date double-click opens a dated new event; title time inference and one-hour default work");
  await dialog.getByRole("checkbox", { name: "검증 사용자", exact: true }).waitFor();
  await dialog.getByRole("checkbox", { name: "검증 사용자", exact: true }).check();
  await dialog.getByRole("checkbox", { name: "검증 동료", exact: true }).check();
  assert.equal(await dialog.locator('input[type="checkbox"]:checked').count(), 2);
  await dialog.getByRole("button", { name: "전체 선택", exact: true }).click();
  assert.equal(await dialog.locator('input[type="checkbox"]:checked').count(), users.length);
  await dialog.getByRole("button", { name: "선택 해제", exact: true }).click();
  assert.equal(await dialog.locator('input[type="checkbox"]:checked').count(), 0);
  await dialog.getByRole("checkbox", { name: "검증 사용자", exact: true }).check();
  await dialog.getByRole("checkbox", { name: "검증 동료", exact: true }).check();
  passed("participant multiple selection, select-all and clear-all are optional and functional");
  await dialog.getByLabel("일정 제목", { exact: true }).fill("검증 줌미팅");
  await dialog.getByLabel("회의 종류", { exact: true }).selectOption({ label: "강사 줌미팅" });
  await dialog.getByLabel("연결 강의", { exact: true }).selectOption(courseId);
  await dialog.getByLabel("시작시간", { exact: true }).selectOption("1260");
  await dialog.getByLabel("소요시간", { exact: true }).selectOption("90");
  await dialog.getByLabel("메모", { exact: true }).fill("강의 자료 확인");
  assert.deepEqual(await dialog.getByLabel("장소", { exact: true }).locator("option").evaluateAll((options) => options.map((option) => option.textContent)), ["온라인", "장소미정", "입력"]);
  await dialog.getByLabel("장소", { exact: true }).selectOption("online");
  assert.equal(await dialog.getByLabel("장소 직접 입력", { exact: true }).count(), 0);
  await dialog.getByLabel("장소", { exact: true }).selectOption("custom");
  await dialog.getByLabel("장소 직접 입력", { exact: true }).fill("오산 테스트 스튜디오");
  const savedResponse = page.waitForResponse((response) => response.url() === `${appOrigin}/api/shared-calendar` && response.request().method() === "POST");
  await dialog.getByRole("button", { name: "일정 등록", exact: true }).click();
  const saved = await savedResponse;
  assert.equal(saved.status(), 201, await saved.text());
  await page.getByRole("status").filter({ hasText: "일정을 저장" }).waitFor();
  const stored = await exclusive(async () => { await db.exec("reset role"); return (await db.query("select * from shared_calendar_events")).rows[0]; });
  if (stored.event_date instanceof Date) stored.event_date = stored.event_date.toISOString().slice(0, 10);
  assert.equal(stored.start_minutes, 1260); assert.equal(stored.duration_minutes, 90); assert.equal(stored.course_id, courseId);
  assert.deepEqual(stored.participant_ids, [users[0].id, users[1].id]);
  assert.equal(stored.location_kind, "custom"); assert.equal(stored.location_text, "오산 테스트 스튜디오");
  passed("normal user creates a Zoom meeting through the real API into RLS-protected SQL");
  await page.goto(`${appOrigin}/services/course-operations/${courseId}`);
  await page.getByRole("heading", { name: "공용캘린더 일정", exact: true }).waitFor();
  await page.getByText("검증 줌미팅", { exact: true }).waitFor();
  await page.getByText("장소: 오산 테스트 스튜디오", { exact: true }).waitFor();
  passed("linked course detail renders persisted calendar event at the bottom");
  await page.goto(`${appOrigin}/calendar`);
  const eventButton = page.getByRole("button", { name: "검증 줌미팅 수정", exact: true });
  await eventButton.click(); assert.equal(await page.getByRole("dialog").count(), 0);
  await eventButton.dblclick(); dialog = page.getByRole("dialog"); await dialog.waitFor();
  await dialog.getByRole("checkbox", { name: "검증 사용자", exact: true }).waitFor();
  assert.equal(await dialog.locator('input[type="checkbox"]:checked').count(), 2);
  const googleLink = dialog.getByRole("link", { name: "내 Google 캘린더로 보내기", exact: true });
  const googleHref = await googleLink.getAttribute("href");
  const chooser = new URL(googleHref);
  assert.equal(chooser.origin, "https://accounts.google.com");
  assert.equal(chooser.pathname, "/AccountChooser");
  const template = new URL(chooser.searchParams.get("continue"));
  const compactDay = stored.event_date.replaceAll("-", "");
  assert.equal(template.origin, "https://calendar.google.com");
  assert.equal(template.searchParams.get("text"), stored.title);
  assert.equal(template.searchParams.get("dates"), `${compactDay}T210000/${compactDay}T223000`);
  assert.equal(template.searchParams.get("ctz"), "Asia/Seoul");
  assert.equal(template.searchParams.get("location"), stored.location_text);
  assert.ok(template.searchParams.get("details").includes(stored.notes));
  assert.equal(await googleLink.getAttribute("target"), "_blank");
  assert.match(await googleLink.getAttribute("rel"), /noopener/u);
  await dialog.getByLabel("일정 제목", { exact: true }).fill("저장하지 않은 변경");
  assert.equal(await googleLink.getAttribute("href"), googleHref);
  await dialog.getByLabel("일정 제목", { exact: true }).fill(stored.title);
  // Stop at the external handoff: no real Google account or calendar is changed.
  await context.route("https://accounts.google.com/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>Google account handoff fixture</title>" }));
  const googlePopup = page.waitForEvent("popup");
  await googleLink.click();
  const popup = await googlePopup;
  await popup.waitForURL(googleHref);
  await popup.close();
  await context.unroute("https://accounts.google.com/**");
  const unchanged = await exclusive(async () => { await db.exec("reset role"); return (await db.query("select title, version from shared_calendar_events where id=$1", [stored.id])).rows[0]; });
  assert.equal(unchanged.title, stored.title); assert.equal(unchanged.version, stored.version);
  const beforeMobile = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  await googleLink.scrollIntoViewIfNeeded();
  assert.ok(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth));
  await page.screenshot({ path: join(tmpdir(), "calendar-google-event.png"), fullPage: true });
  await page.setViewportSize(beforeMobile);
  passed("saved event opens Google account selection in a new tab with Korean times and persisted data; unsaved edits stay local and mobile actions fit");
  await dialog.getByRole("button", { name: "공유", exact: true }).click();
  await dialog.getByRole("status").filter({ hasText: "공유 내용을 클립보드에 복사" }).waitFor();
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(clipboard.includes("검증 줌미팅")); assert.ok(clipboard.includes("강의 자료 확인"));
  assert.ok(clipboard.includes("참여자: 검증 사용자, 검증 동료")); assert.ok(clipboard.includes("21:00~22:30"));
  assert.ok(clipboard.includes("장소: 오산 테스트 스튜디오"));
  passed("event single-click does not edit; double-click restores participants and share copies usable plain text");
  await page.evaluate(() => { Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => { throw new Error("Clipboard denied fixture"); } } }); });
  await dialog.getByRole("button", { name: "공유", exact: true }).click();
  await dialog.getByLabel("공유 텍스트", { exact: true }).waitFor();
  assert.equal(await dialog.getByLabel("공유 텍스트", { exact: true }).inputValue(), clipboard.replaceAll("\r\n", "\n"));
  assert.equal(await dialog.getByLabel("공유 텍스트", { exact: true }).getAttribute("readonly"), "");
  await dialog.getByRole("button", { name: "취소", exact: true }).click();
  passed("clipboard denial provides selectable manual-copy text without modifying the event");
  const targetCell = page.locator("[data-calendar-date]").nth(12);
  const movedDate = await targetCell.getAttribute("data-calendar-date");
  const movedResponse = page.waitForResponse((response) => response.url() === `${appOrigin}/api/shared-calendar/${stored.id}/move`);
  await eventButton.dragTo(targetCell);
  const moved = await movedResponse; assert.equal(moved.status(), 200, await moved.text());
  await page.getByRole("status").filter({ hasText: "일정 날짜를 변경했습니다" }).waitFor();
  const movedEvent = (await moved.json()).event;
  assert.equal(movedEvent.event_date, movedDate); assert.equal(movedEvent.start_minutes, 1260); assert.equal(movedEvent.duration_minutes, 90);
  assert.deepEqual(movedEvent.participant_ids, stored.participant_ids); assert.equal(movedEvent.title, stored.title);
  assert.equal(movedEvent.location_text, stored.location_text);
  assert.equal(movedEvent.version, stored.version + 1);
  passed("native mouse drag changes only the date and preserves title, duration, course and participants");
  const staleMove = await context.request.patch(`${appOrigin}/api/shared-calendar/${stored.id}/move`, { data: { eventDate: createdDate, version: stored.version } });
  assert.equal(staleMove.status(), 409);
  const invalidMove = await context.request.patch(`${appOrigin}/api/shared-calendar/${stored.id}/move`, { data: { eventDate: "2026-02-30", version: movedEvent.version } });
  assert.equal(invalidMove.status(), 400);
  passed("stale moves and invalid dates are rejected instead of overwriting shared changes");
  const colleague = await login(users[1]); await colleague.page.goto(`${appOrigin}/calendar`);
  await colleague.page.getByRole("button", { name: "검증 줌미팅 수정", exact: true }).dblclick();
  dialog = colleague.page.getByRole("dialog");
  await dialog.getByLabel("일정 제목", { exact: true }).fill("동료가 수정한 미팅");
  await dialog.getByRole("button", { name: "변경 저장", exact: true }).click();
  await colleague.page.getByRole("status").filter({ hasText: "일정을 저장" }).waitFor();
  await colleague.page.getByRole("button", { name: "동료가 수정한 미팅 수정", exact: true }).dblclick();
  dialog = colleague.page.getByRole("dialog");
  const changedChooser = new URL(await dialog.getByRole("link", { name: "내 Google 캘린더로 보내기", exact: true }).getAttribute("href"));
  assert.equal(new URL(changedChooser.searchParams.get("continue")).searchParams.get("text"), "동료가 수정한 미팅");
  await dialog.getByRole("button", { name: "취소", exact: true }).click();
  passed("another workspace member can edit shared schedules");
  const latestResponse = await context.request.get(`${appOrigin}/api/shared-calendar?from=${movedDate}&to=${movedDate}`);
  const latestEvent = (await latestResponse.json()).events.find((event) => event.id === stored.id);
  const oldClient = await context.request.patch(`${appOrigin}/api/shared-calendar/${stored.id}`, { data: { title: latestEvent.title, eventDate: latestEvent.event_date, startMinutes: latestEvent.start_minutes, durationMinutes: latestEvent.duration_minutes, meetingTypeId: latestEvent.meeting_type_id, courseId, notes: latestEvent.notes, version: latestEvent.version } });
  assert.equal(oldClient.status(), 200); const oldClientEvent = (await oldClient.json()).event;
  assert.deepEqual(oldClientEvent.participant_ids, stored.participant_ids); assert.equal(oldClientEvent.location_text, stored.location_text);
  passed("older open clients that omit participants preserve the current selection");
  const conflict = await context.request.patch(`${appOrigin}/api/shared-calendar/${stored.id}`, { data: { title: "오래된 수정", eventDate: stored.event_date, startMinutes: 540, durationMinutes: 60, meetingTypeId: stored.meeting_type_id, courseId, notes: "", version: stored.version } });
  assert.equal(conflict.status(), 409, await conflict.text());
  passed("stale version gets 409 instead of overwriting a colleague’s change");
  assert.equal((await context.request.post(`${appOrigin}/api/admin/calendar-meeting-types`, { data: { name: "일반 사용자 종류" } })).status(), 403);
  const denied = await context.request.get(`${appOrigin}/admin/calendar`); assert.equal(denied.status(), 404);
  passed("normal users cannot open admin section or add meeting types");
  const admin = await login(users[2]); await admin.page.goto(`${appOrigin}/admin`);
  await admin.page.getByRole("heading", { name: "회의 항목 추가", exact: true }).waitFor();
  await admin.page.getByLabel("회의 항목 이름", { exact: true }).fill("월간 기획회의");
  await admin.page.getByLabel("칩 배경색").fill("#141414");
  await admin.page.getByRole("button", { name: "항목 추가", exact: true }).click();
  await admin.page.getByRole("status").filter({ hasText: "회의 항목을 추가" }).waitFor();
  const meetingChip = admin.page.getByRole("button", { name: "월간 기획회의 색상 변경" });
  const chipStyle = () => meetingChip.evaluate((chip) => [getComputedStyle(chip).backgroundColor, getComputedStyle(chip).color]);
  assert.deepEqual(await chipStyle(), ["rgb(20, 20, 20)", "rgb(255, 255, 255)"]);
  await meetingChip.click();
  await admin.page.getByLabel("칩 배경색").fill("#eeeeee");
  await admin.page.getByRole("button", { name: "색상 저장" }).click();
  await admin.page.getByRole("status").filter({ hasText: "회의 항목 색상을 변경" }).waitFor();
  await admin.page.reload();
  assert.deepEqual(await chipStyle(), ["rgb(238, 238, 238)", "rgb(0, 0, 0)"]);
  assert.equal((await admin.context.request.post(`${appOrigin}/api/admin/calendar-meeting-types`, { data: { name: "월간 기획회의" } })).status(), 409);
  passed("admin section adds a custom meeting type and rejects duplicates");
  await page.reload();
  await page.getByRole("button", { name: "일정 등록", exact: true }).click();
  dialog = page.getByRole("dialog"); await dialog.getByLabel("회의 종류", { exact: true }).selectOption({ label: "월간 기획회의" });
  assert.equal(await dialog.getByLabel("연결 강의", { exact: true }).count(), 0);
  await dialog.getByRole("button", { name: "취소", exact: true }).click();
  passed("new meeting type is shared; course linking is limited to instructor Zoom");
  const invalid = { title: "시간 검증", eventDate: stored.event_date, startMinutes: 1290, durationMinutes: 60, meetingTypeId: stored.meeting_type_id, courseId: null, notes: "" };
  assert.equal((await context.request.post(`${appOrigin}/api/shared-calendar`, { data: invalid })).status(), 400);
  assert.equal((await context.request.post(`${appOrigin}/api/shared-calendar`, { headers: { Origin: "https://attacker.invalid" }, data: { ...invalid, startMinutes: 480 } })).status(), 403);
  passed("server rejects out-of-range times and cross-origin writes");
  assert.equal((await context.request.post(`${appOrigin}/api/shared-calendar`, { data: { ...invalid, startMinutes: 480, participantIds: ["00000000-0000-4000-8000-000000000099"] } })).status(), 400);
  passed("real API and private DB trigger reject participants outside the workspace");
  await page.getByRole("button", { name: "동료가 수정한 미팅 수정", exact: true }).dblclick();
  dialog = page.getByRole("dialog"); await dialog.getByRole("button", { name: "일정 삭제", exact: true }).click();
  await dialog.getByRole("button", { name: "삭제 확인", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "일정을 삭제" }).waitFor();
  assert.equal((await exclusive(async () => { await db.exec("reset role"); return await db.query("select * from shared_calendar_events"); })).rows.length, 0);
  passed("confirmed deletion removes persisted event for all users");
  const keyboardDate = page.locator("[data-calendar-date]").nth(10).getByRole("button");
  await keyboardDate.focus(); await keyboardDate.press("Enter");
  await page.getByRole("dialog").waitFor(); await page.keyboard.press("Escape");
  passed("keyboard Enter can create an event without requiring mouse double-click");
  // An empty cell (not only its date button) also supports double-click creation.
  await page.locator("[data-calendar-date]").nth(10).dblclick({ position: { x: 35, y: 55 } });
  dialog = page.getByRole("dialog"); await dialog.waitFor();
  await dialog.getByLabel("일정 제목", { exact: true }).fill("11시 참여자 없는 미팅");
  await dialog.getByRole("button", { name: "일정 등록", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "일정을 저장" }).waitFor();
  const noPeople = (await context.request.get(`${appOrigin}/api/shared-calendar?from=${createdDate}&to=${createdDate}`));
  const noPeopleEvent = (await noPeople.json()).events[0];
  assert.deepEqual(noPeopleEvent.participant_ids, []); assert.equal(noPeopleEvent.start_minutes, 660); assert.equal(noPeopleEvent.duration_minutes, 60);
  passed("double-clicking empty date space creates and persists a one-hour event without participants");
  await context.request.delete(`${appOrigin}/api/shared-calendar/${noPeopleEvent.id}`, { data: { version: noPeopleEvent.version } });
  await page.reload();
  participantOutage = true;
  await page.getByRole("button", { name: "일정 등록", exact: true }).click();
  dialog = page.getByRole("dialog"); await dialog.getByRole("alert").filter({ hasText: "참여자 목록을 불러오지 못했습니다" }).waitFor();
  await dialog.getByLabel("일정 제목", { exact: true }).fill("디렉터리 장애 중 미팅");
  await dialog.getByRole("button", { name: "일정 등록", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "일정을 저장" }).waitFor();
  participantOutage = false;
  passed("participant directory failure does not block creating an optional-participant event");
  outage = true; await page.getByRole("button", { name: "일정 새로고침", exact: true }).click();
  const loadAlert = page.getByRole("alert").filter({ hasText: "일정을 처리하지 못했습니다" });
  await loadAlert.waitFor(); outage = false;
  await page.getByRole("button", { name: "일정 새로고침", exact: true }).click();
  await loadAlert.waitFor({ state: "hidden" });
  passed("calendar load failure is visible and retry recovers");
  await page.getByRole("button", { name: "다음 달", exact: true }).click();
  await page.getByRole("button", { name: "일정 등록", exact: true }).waitFor({ state: "visible" });
  await page.getByRole("button", { name: "오늘", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "mobile calendar must not cause horizontal overflow");
  passed("month navigation and mobile layout work without horizontal overflow");
  const sample = `날짜 / 시간 / 구분 / 대상자 / 장소 / 참여 인원
1. 10월 12일(월) / 오전 11시 / 줌 미팅 / 신예영 / 온라인 / 전원
2. 10월 12일(월) / 오후 3시 / 줌 미팅 / 신민철 / 온라인 / 전원
3. 10월 15일(목) / 오후 1시 / 릴스 촬영 / 김선아 / 오산 / 이지선, 윤지혜
4. 10월 16일(금) / 오후 1시 / 릴스 촬영 / 신민철 / 강남 / 이지선, 윤지혜
5. 10월 20일(화) / 오후 2시 / 광고 촬영 / 김선아 / 장소 미정 / 맹예진, 채문기
6. 10월 21일(수) / 오후 2시 / 광고 촬영 / 신민철 / 장소 미정 / 맹예진, 채문기
7. 10월 21일(수) / 시간 미정 / 릴스 촬영 / 김해준 / 장소 미정 / 이지선, 윤지혜
8. 10월 23일(금) / 오전 9시~12시 / 릴스 촬영 / 신예영 / 수서 / 이지선, 윤지혜
9. 10월 23일(금) / 오후 2시~5~6시 / 광고 촬영 / 신예영 / 장소 미정 / 맹예진
10. 10월 29일(목) / 시간 미정 / 광고 촬영 / 김해준 / 장소 미정 / 맹예진`;
  await admin.page.goto(`${appOrigin}/calendar`);
  await admin.page.getByRole("button", { name: "일괄 입력", exact: true }).click();
  dialog = admin.page.getByRole("dialog"); await dialog.waitFor();
  await dialog.getByLabel("적용 연도", { exact: true }).fill("2026");
  await dialog.getByLabel("일정 목록", { exact: true }).fill(sample);
  await dialog.getByRole("button", { name: "분석 및 미리보기", exact: true }).click();
  await dialog.getByRole("region", { name: "10번 일정", exact: true }).waitFor();
  assert.equal(await dialog.getByRole("region").count(), 10);
  const ninth = dialog.getByRole("region", { name: "9번 일정", exact: true });
  assert.equal(await dialog.getByRole("button", { name: "10개 일정 등록", exact: true }).isDisabled(), true);
  await dialog.getByRole("checkbox", { name: /새 구분 추가/u }).check();
  assert.equal(await dialog.getByRole("button", { name: "10개 일정 등록", exact: true }).isDisabled(), true);
  await ninth.getByLabel("종료시간 선택", { exact: true }).selectOption("240");
  assert.equal(await ninth.getByLabel("소요시간", { exact: true }).inputValue(), "240");
  const eighth = dialog.getByRole("region", { name: "8번 일정", exact: true });
  assert.equal(await eighth.getByLabel("소요시간", { exact: true }).inputValue(), "180");
  assert.equal(await eighth.getByLabel("장소 직접 입력", { exact: true }).inputValue(), "수서");
  assert.equal(await dialog.getByRole("region", { name: "7번 일정", exact: true }).getByRole("checkbox", { name: "시간 미정", exact: true }).isChecked(), true);
  await dialog.getByRole("region", { name: "1번 일정", exact: true }).getByLabel("연결 강의", { exact: true }).selectOption(courseId);
  passed("ten-row bulk preview parses locations, participants and TBD times, and requires resolving ambiguous end times and new types");
  const countEvents = () => exclusive(async () => { await db.exec("reset role"); return (await db.query("select count(*)::integer as count from shared_calendar_events")).rows[0].count; });
  const beforeBulk = await countEvents();
  failAfterBulkCommit = true;
  const lostResponse = admin.page.waitForResponse((response) => response.url() === `${appOrigin}/api/shared-calendar/bulk`);
  await dialog.getByRole("button", { name: "10개 일정 등록", exact: true }).click();
  const lost = await lostResponse; assert.equal(lost.status(), 500);
  const originalBulkPayload = lost.request().postDataJSON();
  await dialog.getByRole("alert").filter({ hasText: "서버 처리 여부를 확인하지 못했습니다" }).waitFor();
  assert.equal(await dialog.getByLabel("일정 목록", { exact: true }).isDisabled(), true);
  assert.equal(await countEvents(), beforeBulk + 10);
  const retriedResponse = admin.page.waitForResponse((response) => response.url() === `${appOrigin}/api/shared-calendar/bulk`);
  await dialog.getByRole("button", { name: "10개 일정 등록", exact: true }).click();
  const retried = await retriedResponse; assert.equal(retried.status(), 200, await retried.text());
  const imported = await retried.json(); assert.equal(imported.alreadyImported, true); assert.equal(imported.events.length, 10);
  assert.equal(retried.request().postDataJSON().requestId, originalBulkPayload.requestId);
  assert.equal(await countEvents(), beforeBulk + 10);
  await admin.page.getByRole("status").filter({ hasText: "이미 등록된 10개 일정" }).waitFor();
  passed("bulk RPC atomically creates ten schedules and retry after a lost committed response does not duplicate them");
  const importedEighth = imported.events.find((event) => event.title === "릴스 촬영 · 신예영");
  assert.equal(importedEighth.duration_minutes, 180); assert.equal(importedEighth.location_text, "수서");
  const importedNinth = imported.events.find((event) => event.title === "광고 촬영 · 신예영");
  assert.equal(importedNinth.duration_minutes, 240);
  assert.equal(imported.events.find((event) => event.title === "릴스 촬영 · 김해준").time_tbd, true);
  assert.equal(imported.events.find((event) => event.title === "줌 미팅 · 신예영").participant_ids.length, users.length);
  assert.equal(imported.events.find((event) => event.title === "릴스 촬영 · 김선아").participant_ids.length, 2);
  const replayed = await admin.context.request.post(`${appOrigin}/api/shared-calendar/bulk`, { data: originalBulkPayload });
  assert.equal(replayed.status(), 200); assert.equal(await countEvents(), beforeBulk + 10);
  passed("bulk import persists selected duration, custom locations, all/named participants and safe replay");
  await admin.page.getByRole("button", { name: "릴스 촬영 · 김해준 수정", exact: true }).dblclick();
  dialog = admin.page.getByRole("dialog"); await dialog.waitFor();
  assert.equal(await dialog.getByRole("checkbox", { name: "시간 미정", exact: true }).isChecked(), true);
  assert.equal(await dialog.getByLabel("시작시간", { exact: true }).isDisabled(), true);
  const tbdChooser = new URL(await dialog.getByRole("link", { name: "내 Google 캘린더로 보내기", exact: true }).getAttribute("href"));
  const tbdTemplate = new URL(tbdChooser.searchParams.get("continue"));
  assert.match(tbdTemplate.searchParams.get("dates"), /^\d{8}\/\d{8}$/u);
  assert.ok(tbdTemplate.searchParams.get("details").includes("시간 미정"));
  await dialog.getByText(/시간 미정 일정은 종일 일정으로 열립니다/u).waitFor();
  await dialog.getByLabel("장소", { exact: true }).selectOption("custom");
  await dialog.getByLabel("장소 직접 입력", { exact: true }).fill("강남 스튜디오");
  await dialog.getByRole("button", { name: "변경 저장", exact: true }).click();
  await admin.page.getByRole("status").filter({ hasText: "일정을 저장" }).waitFor();
  assert.ok((await admin.page.getByRole("button", { name: "릴스 촬영 · 김해준 수정", exact: true }).getAttribute("title")).includes("시간 미정"));
  assert.ok((await admin.page.getByRole("button", { name: "릴스 촬영 · 김해준 수정", exact: true }).getAttribute("title")).includes("강남 스튜디오"));
  passed("imported TBD schedule reopens and edits location without exposing a placeholder start time");
  await page.reload();
  await page.getByRole("button", { name: "일괄 입력", exact: true }).click();
  dialog = page.getByRole("dialog"); await dialog.getByLabel("일정 목록", { exact: true }).fill("10월 12일(월) / 11시 / 줌 미팅 / 강사 / 온라인 / 없는사용자");
  await dialog.getByRole("button", { name: "분석 및 미리보기", exact: true }).click();
  await dialog.getByRole("alert").filter({ hasText: "매칭되지 않은 참여자" }).waitFor();
  assert.equal(await dialog.getByRole("button", { name: "1개 일정 등록", exact: true }).isDisabled(), true);
  await dialog.getByRole("button", { name: "참여자 없음", exact: true }).click();
  assert.equal(await dialog.getByRole("button", { name: "1개 일정 등록", exact: true }).isDisabled(), false);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await dialog.getByRole("button", { name: "취소", exact: true }).click();
  assert.equal((await context.request.post(`${appOrigin}/api/shared-calendar/bulk`, { data: originalBulkPayload })).status(), 403);
  assert.equal((await context.request.post(`${appOrigin}/api/shared-calendar/bulk`, { headers: { Origin: "https://attacker.invalid" }, data: originalBulkPayload })).status(), 403);
  passed("unmatched participants require explicit confirmation, mobile bulk UI fits, and non-admin/type and cross-origin writes are rejected");
  await page.goto(`${appOrigin}/calendar`);
  const webinarCell = page.locator('[data-calendar-date="2026-10-20"]');
  const webinarLink = webinarCell.getByRole("link").filter({ hasText: "웨비나 · 캘린더 검증 강의" });
  await webinarLink.waitFor();
  assert.ok((await webinarLink.getAttribute("title")).includes("19:00"));
  assert.equal(await webinarLink.getAttribute("draggable"), "false");
  assert.equal(await webinarLink.getAttribute("href"), `/services/course-operations/${courseId}`);
  await page.getByRole("checkbox", { name: "강의 웨비나 표시", exact: true }).uncheck();
  assert.equal(await webinarLink.count(), 0);
  await page.getByRole("checkbox", { name: "강의 웨비나 표시", exact: true }).check();
  await webinarLink.waitFor();
  await webinarLink.click(); await page.waitForURL(`${appOrigin}/services/course-operations/${courseId}`);
  assert.equal(await page.getByRole("dialog").count(), 0);
  passed("course webinar automatically appears at the Korean start time, toggles off/on, and opens its original course instead of a calendar editor");
  await page.goto(`${appOrigin}/calendar`);
  const leavesToggle = page.getByRole("checkbox", { name: "직원 휴가 표시", exact: true });
  assert.equal(await leavesToggle.isChecked(), false);
  const withoutLeaves = await context.request.get(`${appOrigin}/api/shared-calendar?from=2026-10-01&to=2026-10-31`);
  assert.equal((await withoutLeaves.json()).sources.some((event) => event.source === "leave"), false);
  const leaveResponse = page.waitForResponse((response) => response.url().includes("includeLeaves=true") && response.request().method() === "GET");
  await leavesToggle.check();
  const sourceBody = await (await leaveResponse).json();
  assert.equal(sourceBody.sources.filter((event) => event.source === "leave").length, 3);
  assert.ok(!JSON.stringify(sourceBody).includes("private calendar fixture"));
  await page.locator('[data-calendar-date="2026-10-12"]').getByRole("link").filter({ hasText: "검증 동료 · 종일 휴가" }).waitFor();
  await page.locator('[data-calendar-date="2026-10-15"]').getByRole("link").filter({ hasText: "이지선 · 오전 반차" }).waitFor();
  await page.locator('[data-calendar-date="2026-10-16"]').getByRole("link").filter({ hasText: "윤지혜 · 오후 반차" }).waitFor();
  assert.equal(await page.locator('[data-calendar-date="2026-10-13"]').getByRole("link").count(), 0);
  await leavesToggle.uncheck();
  assert.equal(await page.getByRole("link").filter({ hasText: "검증 동료 · 종일 휴가" }).count(), 0);
  passed("optional leave overlay shows approved colleague full/AM/PM schedules from SQL and never exposes pending leave or private HR notes");
  const mineToggle = page.getByRole("checkbox", { name: "내가 포함된 항목만 보기", exact: true });
  const manualSchedules = page.getByRole("button", { name: / 수정$/u });
  const expectedMine = sourceBody.events.filter((event) => event.participant_ids.includes(users[0].id));
  assert.equal(await mineToggle.isChecked(), false);
  assert.equal(await manualSchedules.count(), sourceBody.events.length);
  assert.equal(expectedMine.length, 2);
  await mineToggle.check();
  assert.equal(await manualSchedules.count(), expectedMine.length);
  for (const event of sourceBody.events) assert.equal(await page.getByRole("button", { name: `${event.title} 수정`, exact: true }).count(), Number(event.participant_ids.includes(users[0].id)));
  await page.getByRole("button", { name: "2026-10-15 일정 보기", exact: true }).click();
  assert.equal(await page.locator('[data-calendar-date="2026-10-15"]').getByRole("button", { name: / 수정$/u }).count(), 0);
  await page.getByLabel("회의 종류 필터").selectOption({ label: "주간회의" });
  assert.equal(await manualSchedules.count(), 0);
  await page.getByLabel("회의 종류 필터").selectOption("");
  assert.equal(await manualSchedules.count(), expectedMine.length);
  await mineToggle.uncheck();
  assert.equal(await manualSchedules.count(), sourceBody.events.length);
  passed("personal filter uses authenticated participant IDs, hides empty/non-member events in the grid, combines with meeting type, and restores all events when cleared");

  const participant = await login(users[3]);
  await participant.page.goto(`${appOrigin}/calendar`);
  await participant.page.getByRole("checkbox", { name: "내가 포함된 항목만 보기", exact: true }).check();
  assert.equal(await participant.page.getByRole("button", { name: / 수정$/u }).count(), sourceBody.events.filter((event) => event.participant_ids.includes(users[3].id)).length);
  await participant.page.getByRole("button", { name: "릴스 촬영 · 김선아 수정", exact: true }).waitFor();
  assert.equal(await participant.page.getByRole("button", { name: "광고 촬영 · 김선아 수정", exact: true }).count(), 0);
  await participant.context.close();
  passed("a second login receives its own authenticated identity and sees its distinct participant schedules");

  await mineToggle.check();
  const personalLeaveResponse = page.waitForResponse((response) => response.url().includes("includeLeaves=true") && response.request().method() === "GET");
  await leavesToggle.check();
  assert.equal((await (await personalLeaveResponse).json()).sources.filter((event) => event.source === "leave").length, 3);
  const colleagueLeave = page.locator('[data-calendar-date="2026-10-12"]').getByRole("link").filter({ hasText: "검증 동료 · 종일 휴가" });
  await colleagueLeave.waitFor(); await webinarLink.waitFor();
  await page.locator('[data-calendar-date="2026-10-15"]').getByRole("link").filter({ hasText: "이지선 · 오전 반차" }).waitFor();
  assert.equal(await manualSchedules.count(), expectedMine.length);
  await page.getByRole("checkbox", { name: "강의 웨비나 표시", exact: true }).uncheck();
  assert.equal(await webinarLink.count(), 0); await colleagueLeave.waitFor();
  assert.equal(await mineToggle.isChecked(), true);
  await page.getByRole("checkbox", { name: "강의 웨비나 표시", exact: true }).check();
  await webinarLink.waitFor();
  await leavesToggle.uncheck(); await colleagueLeave.waitFor({ state: "hidden" });
  assert.equal(await manualSchedules.count(), expectedMine.length);
  await mineToggle.uncheck();
  passed("linked webinars and other employees' approved leave stay independent of the personal filter and follow their own grid display checkboxes");

  course.free_webinar_at = "2026-10-21T10:30:00Z";
  await page.getByRole("button", { name: "일정 새로고침", exact: true }).click();
  const updatedWebinar = page.locator('[data-calendar-date="2026-10-21"]').getByRole("link").filter({ hasText: "웨비나 · 캘린더 검증 강의" });
  await updatedWebinar.waitFor();
  assert.ok((await updatedWebinar.getAttribute("title")).includes("19:30"));
  assert.equal(await webinarLink.count(), 0);
  await page.getByLabel("회의 종류 필터").selectOption({ label: "주간회의" });
  assert.equal(await updatedWebinar.count(), 0);
  await page.getByLabel("회의 종류 필터").selectOption({ label: "웨비나" });
  await updatedWebinar.waitFor();
  await page.getByLabel("회의 종류 필터").selectOption("");
  passed("changing the source webinar date/time moves the overlay without duplicate storage and meeting-type filtering stays accurate");
  leaveOutage = true;
  await leavesToggle.check();
  await page.getByRole("alert").filter({ hasText: "직원 휴가 일정을 불러오지 못했습니다" }).waitFor();
  await updatedWebinar.waitFor();
  assert.ok(await page.getByRole("button", { name: /수정$/u }).count());
  leaveOutage = false; personnelAllowed = false;
  const forbiddenLeaves = await context.request.get(`${appOrigin}/api/shared-calendar?from=2026-10-01&to=2026-10-31&includeLeaves=true`);
  const forbiddenBody = await forbiddenLeaves.json();
  assert.equal(forbiddenLeaves.status(), 200);
  assert.equal(forbiddenBody.sources.some((event) => event.source === "leave"), false);
  assert.match(forbiddenBody.sourcesWarning, /활성 직원/u);
  personnelAllowed = true;
  assert.equal((await context.request.get(`${appOrigin}/api/shared-calendar?from=2026-10-01&to=2026-10-31&includeLeaves=yes`)).status(), 400);
  await exclusive(async () => { await db.exec("reset role"); await db.query("update hr_leave_requests set status='cancelled' where user_id=$1 and leave_date='2026-10-12'", [users[1].id]); });
  const cancelledLeaveResponse = page.waitForResponse((response) => response.url().includes("includeLeaves=true") && response.request().method() === "GET");
  await page.getByRole("button", { name: "일정 새로고침", exact: true }).click();
  const cancelledLeaveBody = await (await cancelledLeaveResponse).json();
  assert.equal(cancelledLeaveBody.sources.filter((event) => event.source === "leave").length, 2);
  assert.equal(cancelledLeaveBody.sourcesWarning, "");
  await page.locator('[data-calendar-date="2026-10-12"]').getByRole("link").filter({ hasText: "검증 동료 · 종일 휴가" }).waitFor({ state: "hidden" });
  assert.equal(await exclusive(async () => { await db.exec("reset role"); return (await db.query("select count(*)::integer as count from hr_leave_requests")).rows[0].count; }), 6);
  passed("cancelling an approved leave removes its overlay on refresh without deleting HR history or copying schedules");
  await leavesToggle.uncheck();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  passed("leave permission denial and outage produce a scoped warning while manual schedules and webinar sources remain usable on mobile");
  await mineToggle.check();
  const membershipEvent = page.getByRole("button", { name: "줌 미팅 · 신예영 수정", exact: true });
  await membershipEvent.dblclick();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: "검증 사용자", exact: true }).uncheck();
  await dialog.getByRole("button", { name: "변경 저장", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "일정을 저장" }).waitFor();
  await membershipEvent.waitFor({ state: "hidden" });
  assert.equal(await mineToggle.isChecked(), true);
  assert.equal(await page.getByRole("button", { name: "줌 미팅 · 신예영", exact: true }).count(), 0);
  await updatedWebinar.waitFor();
  await mineToggle.uncheck();
  await membershipEvent.waitFor();
  passed("saving a participant change immediately removes a no-longer-mine event from the grid without deleting it or hiding the webinar");
  assert.equal(await page.getByText("직원 휴가는 승인된 종일·반차만 표시합니다. 웨비나와 휴가는 원래 강의·휴가 관리 화면에서 수정합니다.", { exact: true }).count(), 0);
  assert.equal(await page.getByText("날짜를 더블클릭하면 등록, 일정을 더블클릭하면 수정합니다. 일정을 다른 날짜로 드래그해 이동할 수 있습니다. 키보드에서는 날짜나 일정에 초점을 맞추고 Enter 키를 누르세요.", { exact: true }).count(), 0);
  await page.reload();
  await page.getByRole("button", { name: "2026-10-12 일정 보기", exact: true }).click();
  assert.equal(await page.getByRole("heading", { name: "2026.10.12 일정", exact: true }).count(), 0);
  for (const viewport of [{ width: 1366, height: 768 }, { width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.evaluate(async () => { window.scrollTo(0, 0); await document.fonts.ready; await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
    const layout = await page.evaluate(() => {
      const grid = document.querySelector("[data-calendar-grid]");
      const cell = document.querySelector('[data-calendar-date="2026-10-12"]');
      const events = cell.querySelector("[data-calendar-events]");
      return { width: innerWidth, height: innerHeight, pageWidth: document.documentElement.scrollWidth, pageHeight: document.documentElement.scrollHeight, gridBottom: grid.getBoundingClientRect().bottom, gridHeight: grid.getBoundingClientRect().height, cellHeight: cell.getBoundingClientRect().height, eventsCount: events.children.length, eventsHeight: events.clientHeight, eventsScrollHeight: events.scrollHeight, eventsOverflow: getComputedStyle(events).overflowY };
    });
    console.log(`CALENDAR_LAYOUT ${JSON.stringify(layout)}`);
    if (process.argv.includes("--screenshots")) {
      const screenshot = join(tmpdir(), `bizup-calendar-compact-${viewport.width}x${viewport.height}-${Date.now()}.png`);
      await page.screenshot({ path: screenshot, fullPage: true });
      console.log(`CALENDAR_SCREENSHOT ${screenshot}`);
    }
    assert.ok(layout.pageWidth <= layout.width, "compact calendar must not create horizontal page overflow");
    assert.ok(layout.cellHeight >= 55, "calendar rows must remain readable while filling the available viewport height");
    assert.ok(layout.gridBottom <= layout.height, "all calendar weeks must fit within the viewport");
    assert.ok(layout.height - layout.gridBottom <= 10, "calendar must fill the viewport down to the page padding");
    assert.ok(layout.eventsCount >= 2, "dense day must preserve every event instead of cutting off the data");
    assert.equal(layout.eventsOverflow, "auto");
    if (viewport.width >= 640) {
      assert.ok(layout.pageHeight <= layout.height + 2, "desktop calendar must not create vertical page scrolling");
      const refreshBounds = await page.getByRole("button", { name: "일정 새로고침", exact: true }).boundingBox();
      for (const name of ["강의 웨비나 표시", "직원 휴가 표시"]) {
        const optionBounds = await page.getByRole("checkbox", { name, exact: true }).locator("..").boundingBox();
        assert.ok(optionBounds.x + optionBounds.width <= refreshBounds.x, `${name} must be to the left of the calendar action buttons`);
        assert.ok(optionBounds.y >= refreshBounds.y && optionBounds.y < refreshBounds.y + refreshBounds.height, "desktop options must share the action toolbar row");
      }
    }
  }
  passed("requested copy is removed, display options sit left of actions, calendar fills desktop and mobile viewports, and dense days retain scrollable events");
  assert.deepEqual(browserErrors, []);
  passed("all calendar and bulk browser flows finish without uncaught client errors");
}
