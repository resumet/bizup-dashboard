// Run after a production build with the same fixture URL and public key used below.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";

const upstream = "https://calendar-fixture.supabase.co";
const workspace = randomUUID();
const token = randomUUID();
const otherToken = randomUUID();
const publicPath = `/public/post-sales/${token}`;
const paymentPath = publicPath + "?view=payment";
const course = { id: randomUUID(), name: "Fixture course", instructor_name: "Fixture instructor", payment_link: "https://example.org/pay" };
const draft = {
  title: "Original publication", intro: "Intro", recap: "Recap", invitation: "", gifts: "", cards: [], videoId: "",
  chatUrl: "https://example.org/chat", giftUrl: "https://drive.google.com/drive/folders/abcdefghijk", replayUrl: "https://youtu.be/abcdefghijk",
};
const user = { id: randomUUID(), email: "fixture@example.invalid", role: "authenticated", aud: "authenticated", app_metadata: {}, user_metadata: {} };
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const claims = [encode({ typ: "JWT", alg: "HS256" }), encode({ sub: user.id, aud: user.aud, iat: now, exp: now + 3600 })].join(".");
const access_token = claims + "." + createHmac("sha256", "local-fixture").update(claims).digest("base64url");
const cookie = "sb-calendar-fixture-auth-token=base64-" + encode({
  user, access_token, refresh_token: "fixture", token_type: "bearer", expires_in: 3600, expires_at: now + 3600,
});

let published = { ...draft, courseName: course.name, instructor: course.instructor_name, paymentUrl: course.payment_link, videoUrl: "" };
let enabled = true;
let courseExists = true;
let revision = 1;
let nextRead;
let appOrigin;
const reads = new Map();

const fixture = createServer(async (request, response) => {
  const send = (status, result) => {
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(JSON.stringify(result));
  };
  const rows = items => send(200, request.headers.accept?.includes("vnd.pgrst.object") ? (items[0] ?? null) : items);
  try {
    const url = new URL(request.url, "http://127.0.0.1");
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
    if (url.pathname === "/auth/v1/user") return send(200, user);
    if (url.pathname.startsWith("/storage/v1/")) return send(404, { message: "Object not found", statusCode: "404" });
    const resource = url.pathname.split("/").at(-1);
    if (resource === "workspace_members") return rows([{ workspace_id: workspace, role: "admin", workspaces: { is_primary: true } }]);
    if (resource === "courses") {
      if (request.method === "DELETE") courseExists = false;
      return rows(courseExists ? [course] : []);
    }
    if (resource === "course_post_sales_pages") {
      assert.equal(url.searchParams.get("select"), "published");
      assert.equal(url.searchParams.get("public_enabled"), "eq.true");
      assert.equal(url.searchParams.get("published"), "not.is.null");
      const requested = url.searchParams.get("token")?.replace(/^eq\./, "");
      reads.set(requested, (reads.get(requested) ?? 0) + 1);
      if (requested === otherToken) return rows([{ published: { ...published, title: "Other publication" } }]);
      const snapshot = requested === token && courseExists && enabled ? [{ published }] : [];
      if (nextRead && requested === token) {
        const gate = nextRead;
        nextRead = undefined;
        gate.started.resolve();
        await gate.finish.promise;
      }
      return rows(snapshot);
    }
    if (resource === "set_post_sales_public_access" || resource === "save_course_post_sales_page") {
      assert.equal(body.p_revision, revision);
      assert.equal(body.p_workspace, workspace);
      assert.equal(body.p_course, course.id);
      if (resource === "set_post_sales_public_access") enabled = body.p_enabled;
      else if (body.p_snapshot) published = body.p_snapshot;
      return send(200, { revision: ++revision, publicUrl: appOrigin + publicPath, enabled });
    }
    return rows([]);
  } catch (error) {
    return send(500, { message: error.message });
  }
});

const listen = server => new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const close = server => new Promise(resolve => server.close(resolve));
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
await listen(fixture);
const portProbe = createServer();
await listen(portProbe);
const appPort = portProbe.address().port;
await close(portProbe);
appOrigin = `http://127.0.0.1:${appPort}`;
const app = spawn(process.execPath, [
  "--import", new URL("./fixtures/invite-auth-fetch.mjs", import.meta.url).href,
  "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(appPort),
], {
  windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: upstream, NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture-public-key",
    SUPABASE_SERVICE_ROLE_KEY: "fixture-service-key", PRIMARY_WORKSPACE_ID: workspace, INVITE_TEST_LOCAL_ONLY: "1",
    INVITE_TEST_SUPABASE_ORIGIN: upstream, INVITE_TEST_FIXTURE_ORIGIN: `http://127.0.0.1:${fixture.address().port}` },
});
let output = "";
for (const stream of [app.stdout, app.stderr]) stream.on("data", chunk => { output = (output + chunk).slice(-3000); });
const checkPage = async (path, title) => {
  // Block streaming so a hidden page returns its HTTP 404 before any shell HTML.
  const response = await fetch(appOrigin + path, { headers: { "User-Agent": "Googlebot" } });
  const html = await response.text();
  assert.equal(response.status, title ? 200 : 404);
  if (title) assert.ok(html.includes(title), title);
  return html;
};
const mutate = async (action, fields) => {
  const response = await fetch(`${appOrigin}/api/course-operations/${course.id}/post-sales`, {
    method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify({ action, revision, ...fields }),
  });
  assert.equal(response.status, 200, await response.text());
};

try {
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    if (app.exitCode !== null) throw Error("Next server exited");
    try { ready = (await fetch(appOrigin + "/login")).ok; } catch { /* Booting. */ }
    if (!ready) await delay(200);
  }
  assert.ok(ready, "Next server must be ready");
  await checkPage(publicPath, draft.title);
  await checkPage(publicPath, draft.title);
  const paymentHtml = await checkPage(paymentPath, draft.title);
  assert.ok(paymentHtml.includes("정규강의 일정 및 커리큘럼 안내") && paymentHtml.includes("신용카드 무이자 할부 안내"));
  assert.ok(paymentHtml.includes(course.payment_link));
  const header = paymentHtml.match(/<article\b[^>]*>\s*(<header\b[\s\S]*?<\/header>)/)?.[1] ?? "";
  assert.ok(header.includes(course.instructor_name) && header.includes("무료 단톡방 참가하기"));
  assert.ok(header.includes(`href="${draft.chatUrl}"`));
  assert.ok(!paymentHtml.includes("무료강의 다시보기"));
  await checkPage("/public/post-sales/" + token.toUpperCase(), draft.title);
  assert.equal(reads.get(token), 1, "three public visits must share one published DB read");
  const other = "/public/post-sales/" + otherToken;
  await checkPage(other, "Other publication");
  await mutate("save", { draft: { ...draft, title: "Hidden draft" } });
  const publicHtml = await checkPage(publicPath, draft.title);
  assert.ok(!publicHtml.includes("Hidden draft"));
  assert.equal(reads.get(token), 1);
  await mutate("publish", { draft: { ...draft, title: "New publication" } });
  await checkPage(publicPath, "New publication");
  await checkPage(other, "Other publication");
  assert.equal(reads.get(otherToken), 1, "another public token must keep its cached copy");
  await mutate("set-access", { enabled: false });
  await checkPage(publicPath);
  await checkPage(paymentPath);
  await mutate("set-access", { enabled: true });
  await checkPage(publicPath, "New publication");
  await checkPage(paymentPath, "New publication");

  for (const action of ["set-access", "publish"]) {
    await mutate("set-access", { enabled: true });
    const gate = { started: Promise.withResolvers(), finish: Promise.withResolvers() };
    nextRead = gate;
    const oldReader = checkPage(publicPath, published.title);
    const timeout = setTimeout(() => gate.started.reject(Error("Expected a cold published DB read")), 10_000);
    try {
      await gate.started.promise;
      await mutate(action, action === "publish" ? { draft: { ...draft, title: "Replacement" } } : { enabled: false });
    } finally {
      clearTimeout(timeout);
      gate.finish.resolve();
      await oldReader;
    }
    await checkPage(publicPath, action === "publish" ? "Replacement" : undefined);
  }

  const deleted = await fetch(`${appOrigin}/api/course-operations/${course.id}`, { method: "DELETE", headers: { cookie } });
  assert.equal(deleted.status, 200, await deleted.text());
  await checkPage(publicPath);
  const unknown = randomUUID();
  await checkPage("/public/post-sales/" + unknown);
  await checkPage("/public/post-sales/" + unknown);
  assert.equal(reads.get(unknown), 2, "missing pages must not be stored as published entries");
  console.log("PASS Three visits / one published DB read, draft isolation, targeted publication, disable/enable, both in-flight races and cascading deletion.");
} catch (error) {
  console.error(output);
  throw error;
} finally {
  app.kill();
  fixture.closeAllConnections();
  await close(fixture);
}
