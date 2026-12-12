// Run against a production build made with the same fixture Supabase URL and key.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID, createHmac } from "node:crypto";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PACKAGE_PATH || "playwright");
const upstream = "https://calendar-fixture.supabase.co";
const workspace = randomUUID();
const user = { id: randomUUID(), email: "course-list@example.invalid", aud: "authenticated", role: "authenticated", user_metadata: {}, app_metadata: {} };
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const expires = Math.floor(Date.now() / 1000) + 3600;
const claims = [encode({ alg: "HS256", typ: "JWT" }), encode({ sub: user.id, exp: expires, aud: user.aud })].join(".");
const token = claims + "." + createHmac("sha256", "local-fixture").update(claims).digest("base64url");
const cookie = { name: "sb-calendar-fixture-auth-token", value: "base64-" + encode({ access_token: token, refresh_token: "fixture", expires_at: expires, user }) };
const archivedStatuses = ["completed", "canceled", "on_hold"];
const statuses = ["ongoing", ...archivedStatuses, "encore", "preparing"];
const courses = statuses.map(status => ({
  id: randomUUID(), name: "Fixture " + status, status, instructor_name: "Teacher", cohort: "1",
  free_webinar_at: "2026-12-20T05:00:00Z", starts_at: "2026-12-22", updated_at: new Date().toISOString(),
  required_tasks: [], course_options: [{ count: 0 }], course_jobs: [{ count: 0 }], message_studio_projects: [{ count: 0 }],
}));
const january = { ...courses[0], id: randomUUID(), name: "January webinar", free_webinar_at: "2026-12-31T15:00:00Z" };
const previousJanuary = { ...january, id: randomUUID(), name: "Last January", free_webinar_at: "2026-01-10T10:00:00Z" };
const unscheduled = { ...courses[0], id: randomUUID(), name: "Unscheduled webinar", free_webinar_at: "" };
courses.push(january, previousJanuary, unscheduled);
const groupReads = [];
const activityReads = [];
const fixture = createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  const resource = url.pathname.split("/").at(-1);
  const send = data => {
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify(data));
  };
  if (url.pathname === "/auth/v1/user") return send(user);
  if (resource === "workspace_members") return send([{ workspace_id: workspace, role: "user" }]);
  if (resource === "courses") {
    const id = url.searchParams.get("id")?.replace(/^eq\./, "");
    if (id) {
      const course = courses.find(row => row.id === id);
      if (request.method === "PATCH" && course) {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        course.status = JSON.parse(Buffer.concat(chunks).toString()).status;
        response.statusCode = 204;
        return response.end();
      }
      return send(request.headers.accept?.includes("vnd.pgrst.object") ? course ?? null : course ? [course] : []);
    }
    const status = url.searchParams.get("status")?.replace(/^eq\./, "");
    const result = courses.filter(course => !status || course.status === status);
    if (url.searchParams.get("select")?.includes("required_tasks")) groupReads.push(status || "all");
    return send(result);
  }
  if (resource === "course_operations_status_counts" || resource === "course_operations_list_activity") {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    if (body.p_workspace_id !== workspace) {
      response.statusCode = 400;
      return send({ message: "Unexpected workspace" });
    }
    if (resource === "course_operations_status_counts") return send(statuses.map(status => ({ status, course_count: courses.filter(course => course.status === status).length })));
    activityReads.push(body.p_status);
    return send(courses.filter(course => course.status === body.p_status).map(course => ({
      course_id: course.id, wbs_total_item_count: 3, wbs_overdue_item_count: 1, google_ad_lead_cost: null,
      meta_ad_lead_cost: null, ad_performance_dashboard_id: null, ad_leads: 0, chat_room_members: null, free_applicant_count: 0,
    })));
  }
  return send([]);
});
const listen = server => new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const close = server => new Promise(resolve => server.close(resolve));
await listen(fixture);
const portProbe = createServer();
await listen(portProbe);
const port = portProbe.address().port;
await close(portProbe);
const origin = "http://127.0.0.1:" + port;
const app = spawn(process.execPath, [
  "--import", new URL("./fixtures/invite-auth-fetch.mjs", import.meta.url).href,
  "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port),
], {
  windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: upstream, NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture-public-key",
    SUPABASE_SERVICE_ROLE_KEY: "fixture-service-key", PRIMARY_WORKSPACE_ID: workspace, INVITE_TEST_LOCAL_ONLY: "1",
    INVITE_TEST_SUPABASE_ORIGIN: upstream, INVITE_TEST_FIXTURE_ORIGIN: "http://127.0.0.1:" + fixture.address().port },
});
let output = "";
for (const pipe of [app.stdout, app.stderr]) pipe.on("data", data => { output = (output + data).slice(-2000); });
let browser;
try {
  let ready = false;
  for (let i = 0; i < 100 && !ready && app.exitCode === null; i++) {
    try { ready = (await fetch(origin + "/login")).ok; } catch { /* Server is starting. */ }
    if (!ready) await delay(200);
  }
  assert.ok(ready, output);
  const path = "/services/course-operations";
  const initial = await fetch(origin + path, { headers: { cookie: cookie.name + "=" + cookie.value } });
  const html = await initial.text();
  assert.equal(initial.status, 200);
  assert.ok(html.includes(courses[0].name), output);
  assert.ok(html.includes(courses[4].name));
  for (const course of courses.filter(course => archivedStatuses.includes(course.status))) assert.ok(!html.includes(course.name), "Initial response included " + course.status);
  assert.deepEqual([...groupReads].sort(), ["encore", "ongoing"]);
  assert.deepEqual([...activityReads].sort(), ["encore", "ongoing"]);
  browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL });
  const page = await browser.newPage();
  await page.context().addCookies([{ ...cookie, url: origin }]);
  const requested = [];
  const archivePath = "/api/course-operations/list";
  let failCanceled = true;
  await page.route("**/api/course-operations/list?*", async route => {
    const status = new URL(route.request().url()).searchParams.get("status");
    requested.push(status);
    if (status === "canceled" && failCanceled) {
      failCanceled = false;
      return route.fulfill({ status: 503, json: { message: "Fixture retry" } });
    }
    return route.continue();
  });
  await page.goto(origin + path);
  const section = title => page.getByRole("region", { name: title + " 강의", exact: true });
  const toggle = title => section(title).getByRole("button", { name: new RegExp("^" + title) }).click();
  await page.getByRole("link", { name: courses[0].name, exact: true }).waitFor();
  const months = page.getByRole("group", { name: "웨비나 진행 월" });
  const jan = months.getByRole("button", { name: "2027년 1월" });
  const dec = months.getByRole("button", { name: "2026년 12월" });
  assert.equal(await months.getByRole("button").count(), 3);
  assert.notEqual(await jan.evaluate(el => getComputedStyle(el).backgroundColor), await dec.evaluate(el => getComputedStyle(el).backgroundColor));
  await jan.click();
  assert.equal(await jan.getAttribute("aria-pressed"), "true");
  const active = section("진행");
  assert.deepEqual(await active.getByRole("link").allTextContents(), [january.name]);
  await page.getByRole("button", { name: "카드", exact: true }).click();
  await active.getByRole("link", { name: january.name, exact: true }).waitFor();
  await dec.click();
  assert.equal(await active.getByRole("link").count(), 2);
  await active.getByRole("link", { name: courses[0].name, exact: true }).waitFor();
  await active.getByRole("link", { name: /Fixture encore/ }).getByText("(앵콜)", { exact: true }).waitFor();
  await page.getByRole("button", { name: "캘린더", exact: true }).click();
  await page.getByRole("region", { name: "진행 강의 일정" }).getByText("(앵콜)", { exact: true }).first().waitFor();
  await jan.click();
  await page.getByRole("region", { name: "진행 강의 일정" }).locator("strong").filter({ hasText: "2027년 1월" }).waitFor();
  await jan.click();
  assert.equal(await months.getByRole("button", { pressed: true }).count(), 0);
  await page.getByRole("button", { name: "리스트", exact: true }).click();
  assert.equal(await active.getByRole("link").count(), 5);
  await active.getByRole("link", { name: /Fixture encore/ }).getByText("(앵콜)", { exact: true }).waitFor();
  await active.getByRole("link", { name: unscheduled.name }).waitFor();
  await section("준비중").getByRole("link", { name: "Fixture preparing" }).waitFor();
  assert.deepEqual(requested, ["preparing"]);
  await toggle("완료");
  await section("완료").getByRole("link", { name: courses[1].name }).waitFor();
  await toggle("완료");
  await page.getByRole("button", { name: "카드", exact: true }).click();
  await toggle("완료");
  await section("완료").getByRole("link", { name: courses[1].name }).waitFor();
  assert.deepEqual(requested, ["preparing", "completed"]);
  await toggle("취소");
  await section("취소").getByRole("button", { name: /다시/ }).click();
  await section("취소").getByRole("link", { name: courses[2].name }).waitFor();
  await page.getByRole("button", { name: "캘린더", exact: true }).click();
  await toggle("보류");
  await section("보류").getByRole("link", { name: courses[3].name }).waitFor();
  assert.deepEqual(requested, ["preparing", "completed", "canceled", "canceled", "on_hold"]);
  assert.deepEqual(groupReads.filter(status => archivedStatuses.includes(status)), archivedStatuses);
  assert.deepEqual(activityReads.filter(status => archivedStatuses.includes(status)), archivedStatuses);
  await page.getByRole("button", { name: "리스트", exact: true }).click();
  await active.getByRole("button", { name: january.name + " 관리 메뉴" }).click();
  await page.getByRole("menuitem", { name: "상태 변경" }).click();
  const dialog = page.getByRole("dialog", { name: "강의 상태 변경" });
  await dialog.getByRole("combobox").click();
  await page.getByRole("option", { name: "앵콜", exact: true }).click();
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  await active.getByRole("link", { name: /January webinar/ }).getByText("(앵콜)", { exact: true }).waitFor();
  assert.equal(january.status, "encore");
  await active.getByRole("button", { name: january.name + " 관리 메뉴" }).click();
  await page.getByRole("menuitem", { name: "상태 변경" }).click();
  await dialog.getByRole("combobox").click();
  await page.getByRole("option", { name: "준비중", exact: true }).click();
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  await section("준비중").getByRole("link", { name: january.name, exact: true }).waitFor();
  assert.equal(await active.getByRole("link", { name: january.name, exact: true }).count(), 0);
  assert.equal(january.status, "preparing");
  const anonymous = await fetch(origin + archivePath + "?status=completed");
  assert.equal(anonymous.status, 401);
  console.log("PASS Initial response contains ongoing and encore courses with the encore chip. Archive groups load on open, share results across views, support retry and require authentication.");
} finally {
  await browser?.close();
  app.kill();
  fixture.closeAllConnections();
  await close(fixture);
}
