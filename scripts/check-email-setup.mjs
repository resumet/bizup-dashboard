import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { createRequire } from "node:module";
import { createHash, randomBytes, randomUUID } from "node:crypto";

const require = createRequire(import.meta.url);
require("tsx/cjs");
require.cache[require.resolve("server-only")] = { loaded: true, exports: {} };
Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: "https://local.invalid",
  SUPABASE_SERVICE_ROLE_KEY: "fixture",
  EMAIL_PUBLIC_ORIGIN: "https://example.org",
});
const {
  GET,
  PATCH,
  POST,
  DELETE,
} = require("../src/app/api/v1/email-nurturing/route.ts");
const docs = require("../src/app/api/v1/email-nurturing/docs/route.ts");
const base = "https://example.org/api/v1/email-nurturing";
const ticket = randomBytes(32).toString("hex");
let hash = createHash("sha256")
  .update("email-ai:ticket:" + ticket)
  .digest("hex");
const id = randomUUID(),
  issuer = randomUUID();
let role = "admin",
  saved;
globalThis.fetch = async (url, init) => {
  const u = new URL(url);
  assert.equal(u.host, "local.invalid");
  const path = u.pathname.split("/").at(-1);
  if (path === issuer)
    return Response.json({ id: issuer, email: "test@example.org" });
  if (path === "email_setup_keys") {
    if (
      u.searchParams.get("key_hash") !== "eq." + hash ||
      u.searchParams.get("course_id") !== "eq." + id
    )
      return Response.json([]);
    assert.ok(u.searchParams.get("expires_at").startsWith("gt."));
    if (init.method === "PATCH") hash = JSON.parse(init.body).key_hash;
    if (init.method === "DELETE") hash = null;
    return Response.json([
      {
        issued_by: issuer,
        course_id: id,
        expires_at: new Date(Date.now() + 86400000).toISOString(),
      },
    ]);
  }
  if (path === "courses")
    return Response.json({
      id,
      name: "Test",
      workspace_id: randomUUID(),
      free_webinar_at: "2027-01-07T10:30:00Z",
      free_kakao_room_1_link: "https://example.org/chat",
    });
  if (path === "workspace_members") return Response.json([{ role }]);
  if (path === "email_templates" && u.searchParams.has("updated_at"))
    return Response.json([{ draft_schedule: { step: "welcome_nurture", delayMinutes: 25 } }]);
  if (path === "email_templates") {
    const receipt = saved?.p_drafts.find(d => d.schedule.step === "welcome");
    if (receipt) return Response.json([{ draft_schedule: receipt.schedule, content: receipt.content, updated_at: new Date().toISOString() }]);
  }
  if (["email_campaigns", "email_settings", "email_templates"].includes(path))
    return Response.json([]);
  if (path === "save_email_setup") {
    saved = JSON.parse(init.body);
    return new Response(null, { status: 204 });
  }
  throw Error("Unexpected request");
};
const headers = {
  "x-bizup-course": id,
  origin: "https://example.org",
  "Content-Type": "application/json",
};
const write = (body) =>
  PATCH(
    new Request(base, { method: "PATCH", headers, body: JSON.stringify(body) }),
  );
assert.equal((await GET(new Request(base))).status, 401);
const redeem = () =>
  POST(
    new Request(base, {
      method: "POST",
      headers,
      body: JSON.stringify({ ticket }),
    }),
  );
const results = await Promise.all([redeem(), redeem()]);
assert.deepEqual(results.map((r) => r.status).sort(), [200, 401]);
const cookie = results.find((r) => r.ok).headers.get("set-cookie");
for (const part of ["HttpOnly", "Secure", "SameSite=strict"])
  assert.ok(cookie.includes(part));
assert.ok(!cookie.includes(ticket));
headers.cookie = cookie.split(";")[0];
assert.equal(
  (
    await GET(
      new Request(base, {
        headers: { ...headers, "x-bizup-course": randomUUID() },
      }),
    )
  ).status,
  401,
);
assert.equal(
  (
    await PATCH(
      new Request(base, {
        method: "PATCH",
        headers: { ...headers, origin: "https://other.example" },
      }),
    )
  ).status,
  403,
);
const view = await GET(new Request(base, { headers }));
assert.equal(view.status, 200);
const { stages } = await view.json();
assert.equal(stages.length, 9);
assert.equal(stages[1].step, "welcome_nurture");
assert.equal(stages[1].delayMinutes, 10);
assert.equal(stages[1].enabled, false);
const text = await docs.GET(new Request(base + "/docs")).text();
const sample = JSON.parse(
  text.slice(text.indexOf("{\n"), text.indexOf("## 단계")),
);
assert.equal((await write(sample)).status, 200);
assert.equal(saved.p_course, id);
assert.equal(saved.p_hash, hash);
assert.deepEqual(
  saved.p_drafts.map((d) => d.schedule.time),
  ["10:00:00", "10:00:00", "19:00:00"],
);
assert.equal(saved.p_drafts[0].schedule.delayMinutes, 10);
const nurture = sample.drafts[0];
assert.equal((await write({ drafts: [{ ...nurture, version: new Date().toISOString() }] })).status, 200);
assert.equal(saved.p_drafts[0].schedule.delayMinutes, 25);
for (const patch of [{ step: "welcome" }, { delayMinutes: 0 }, { action: "test" }, { enabled: true }]) {
  assert.equal((await write({ drafts: [{ ...nurture, ...patch }] })).status, 400);
}
assert.equal((await write({ ...sample, activate: true })).status, 400);
role = "user";
assert.equal((await write(sample)).status, 401);
role = "admin";
assert.equal(
  (await DELETE(new Request(base, { method: "DELETE", headers }))).status,
  200,
);
assert.equal((await GET(new Request(base, { headers }))).status, 401);
console.log(
  "PASS API docs example, auth, course scope, drafts and permission changes",
);

hash = createHash("sha256")
  .update("email-ai:ticket:" + ticket)
  .digest("hex");
const bundle = await build({
  stdin: {
    contents: `import {createRoot} from "react-dom/client";
  import {DraftEditor} from "./src/app/email-ai/[courseId]/draft-editor";
  createRoot(document.body).render(<DraftEditor courseId="${id}"/>);`,
    loader: "tsx",
    resolveDir: process.cwd(),
  },
  write: false,
  bundle: true,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
});
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || undefined,
  headless: true,
});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  const calls = [];
  await page.route("**/*", async (route) => {
    const req = route.request();
    assert.ok(!req.url().includes(ticket));
    if (req.resourceType() === "document")
      return route.fulfill({
        contentType: "text/html",
        body: "<html><body></body></html>",
      });
    if (req.url() !== base) return route.abort();
    calls.push(req.method());
    const result = await GET(
      new Request(base, {
        method: req.method(),
        headers: await req.allHeaders(),
        body: req.postData() || undefined,
      }),
    );
    return route.fulfill({
      status: result.status,
      headers: Object.fromEntries(result.headers),
      body: await result.text(),
    });
  });
  await page.goto("https://example.org/email-ai/" + id + "#" + ticket);
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("인증하고 초안 열기").waitFor();
  assert.equal(calls.length, 0);
  await button("인증하고 초안 열기").click();
  await page.getByLabel("D-Day 오전 10시 제목").fill("테스트");
  await page.getByLabel("D-Day 오전 10시 본문").fill("테스트 내용");
  assert.equal(await page.getByLabel("신청 완료 안내 발송 시각").count(), 0);
  await page.getByLabel("웰컴 제목").fill("강사 소개");
  await page.getByLabel("웰컴 미리보기 문구").fill("첫인사");
  await page.getByLabel("웰컴 본문").fill(nurture.content.body);
  const receipt = { subject: "신청이 접수되었습니다", preview: "특강 참여 안내", body: "참여 방법입니다.\n[버튼:입장]({{group_chat_link}})" };
  const title = page.getByLabel("신청 완료 안내 제목");
  assert.equal(await title.inputValue(), stages[0].content.subject);
  await title.fill(receipt.subject);
  await page.getByLabel("신청 완료 안내 미리보기 문구").fill(receipt.preview);
  await page.getByLabel("신청 완료 안내 본문").fill(receipt.body);
  await button("초안 저장").click();
  await page.getByText(/신청 완료 안내.*저장됨/).waitFor();
  assert.equal(await title.inputValue(), receipt.subject);
  await button("연동 종료").click();
  await page.getByText("연동이 종료되었습니다.").waitFor();
  assert.deepEqual(calls, ["POST", "GET", "PATCH", "GET", "DELETE"]);
  assert.equal(saved.p_drafts.length, 3);
  assert.equal(saved.p_drafts[2].schedule.step, "welcome");
  assert.deepEqual(saved.p_drafts[2].content, receipt);
  assert.equal(saved.p_drafts[1].schedule.step, "welcome_nurture");
  assert.deepEqual(saved.p_drafts[1].content, { subject: "강사 소개", preview: "첫인사", body: nurture.content.body });
  assert.equal(saved.p_drafts[0].content.subject, "테스트");
  console.log(
    "PASS browser ticket exchange, cookie, edit, save and disconnect",
  );
} finally {
  await browser.close();
}
