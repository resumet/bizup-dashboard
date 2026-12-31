import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { createRequire } from "node:module";
import { randomBytes, randomUUID } from "node:crypto";

const require = createRequire(import.meta.url);
require("tsx/cjs");
require.cache[require.resolve("server-only")] = { loaded: true, exports: {} };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://local.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture";
const { NextRequest } = require("next/server");
const { warmupHash } = require("../src/lib/warmup/ai-grant.ts");
const {
  template,
  publicReading,
  snapshot,
} = require("../src/lib/warmup/model.ts");
const api = require("../src/app/api/v1/warmup/[id]/route.ts");
const id = randomUUID(),
  issuer = randomUUID(),
  token = randomBytes(32).toString("hex");
const origin = "https://example.org",
  base = origin + "/api/v1/warmup/" + id;
const course = {
  name: "연습 강의",
  instructor_name: "김강사",
  cohort: "3",
  free_webinar_at: "2027-01-07T10:30:00Z",
};
const row = {
  ai_issued_by: issuer,
  workspace_id: randomUUID(),
  course_id: randomUUID(),
  revision: 1,
  ai_expires_at: new Date(Date.now() + 86400000).toISOString(),
  ai_key_hash: warmupHash("ticket", token),
  draft: { ...template(course), cover: "https://example.org/a.png" },
};
let role = "marketer";
globalThis.fetch = async (url, init) => {
  const u = new URL(url);
  assert.equal(u.host, "local.invalid");
  const table = u.pathname.split("/").at(-1);
  if (table === issuer)
    return Response.json({ id: issuer, email: "test@example.org" });
  if (table === "courses") return Response.json([course]);
  if (table === "workspace_members") return Response.json([{ role }]);
  assert.equal(table, "warmup_campaigns");
  const q = u.searchParams;
  assert.ok(q.get("ai_expires_at").startsWith("gt."));
  if (
    q.get("id") !== "eq." + id ||
    q.get("ai_key_hash") !== "eq." + row.ai_key_hash
  )
    return Response.json([]);
  if (init.method === "PATCH") {
    const body = JSON.parse(init.body);
    if (body.draft) {
      assert.deepEqual(Object.keys(body).sort(), [
        "draft",
        "revision",
        "updated_at",
      ]);
      assert.equal(q.get("revision"), "eq." + row.revision);
    }
    Object.assign(row, body);
  }
  return Response.json([row]);
};
const request = (method, body, headers = {}) =>
  api[method](
    new NextRequest(base, {
      method,
      headers: { origin, "x-warmup": "1", ...headers },
      body,
    }),
    { params: Promise.resolve({ id }) },
  );
assert.equal((await request("GET")).status, 401);
assert.equal(
  (
    await request("POST", JSON.stringify({ ticket: token }), {
      origin: "https://other.example",
    })
  ).status,
  403,
);
const bundle = await build({
  stdin: {
    contents: `
 import {createRoot} from "react-dom/client";
 import {WarmupDraft} from "./src/app/warmup-ai/[id]/warmup-draft";
 import {ToastProvider} from "./src/components/ui/toast";
 createRoot(document.body).render(<ToastProvider><WarmupDraft id="${id}"/></ToastProvider>);`,
    loader: "tsx",
    resolveDir: process.cwd(),
  },
  write: false,
  bundle: true,
  jsx: "automatic",
  define: { "process.env": "{}", "process.env.NODE_ENV": '"production"' },
});
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || undefined,
  headless: true,
});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  page.on("pageerror", (err) => console.error(err.message));
  await page.route("**/*", async (route) => {
    const req = route.request();
    assert.ok(!req.url().includes(token));
    if (req.resourceType() === "document")
      return route.fulfill({
        contentType: "text/html",
        body: "<html><body></body></html>",
      });
    if (req.url() !== base) return route.abort();
    const res = await request(
      req.method(),
      req.postData() || undefined,
      await req.allHeaders(),
    );
    return route.fulfill({
      status: res.status,
      headers: Object.fromEntries(res.headers),
      body: await res.text(),
    });
  });
  await page.goto(origin + "/warmup-ai/" + id + "#" + token);
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("인증하고 초안 열기");
  await page.getByLabel("인트로 문구").fill("시작해요");
  assert.equal(new URL(page.url()).hash, "");
  assert.equal(
    (await request("POST", JSON.stringify({ ticket: token }))).status,
    401,
  );
  for (let n = 7; n > 0; n--) {
    await click("D-" + n);
    await page.getByLabel("미션 제목").fill("미션 " + n);
    await page.getByText("추가 설정",{exact:true}).click();
    await click("글 추가");
    await page.getByLabel("글 제목").fill("글 " + n);
    await page.getByLabel("글 본문").fill("본문 " + n);
  }
  await click("미션·문항 일괄 등록");
  await click("예시 불러오기");
  assert.equal(await page.getByText("단일 선택 · 선택지 5개").count(),3);
  await click("문항 추가");
  await page.getByLabel("질문 유형").selectOption("objective");
  await click("질문 추가");
  await page.getByLabel("객관식 내용").fill("정답은?");
  await page.getByLabel("정답",{exact:true}).last().check();
  await page.getByLabel("질문 유형").selectOption("vote");
  await click("질문 추가");
  await page.getByLabel("A/B 투표 내용").fill("선택은?");
  await page.getByPlaceholder("응답 제출 후 보여줄 문구").fill("제출 감사합니다.");
  await page.getByLabel("이미지 주소").first().fill("https://example.org/done.jpg");
  await click("상품 비교 추가");
  await page.getByLabel("비교표 제목").fill("상품 조건 비교");
  await page.getByLabel("2행 a").fill("16,900원");
  await page.getByLabel("제출 후 공개할 강사 해설").fill("먼저 경쟁 강도를 살펴보세요.");
  await click("초안 저장");
  await page.getByText("챌린지 초안을 저장했습니다.").first().waitFor();
  assert.equal(row.draft.intro, "시작해요");
  const published = snapshot(row.draft, course);
  for (const day of published.days) {
    assert.equal(day.title, "미션 " + day.n);
    assert.equal(
      publicReading(published, day.readings[0].id, Date.parse(day.unlock))
        .content[0].content,
      "본문 " + day.n,
    );
  }
  const questions = published.days[6].blocks.filter(b=>b.type==="single");
  assert.deepEqual(questions.map(q=>q.options.length),[5,5,5]);
  assert.equal(questions[1].options[4],"500만원 이상");
  assert.equal(published.days[6].responseMessage,"제출 감사합니다.");
  assert.equal(published.days[6].completionImage,"https://example.org/done.jpg");
  assert.equal(published.days[6].blocks.find(b=>b.type==="objective").correctIndex,1);
  const item = published.days[6].blocks.find(b=>b.type==="comparison");
  assert.equal(item.comparison.rows[1].a,"16,900원");
  assert.equal(item.explanation,"먼저 경쟁 강도를 살펴보세요.");
  await click("D-4");
  await click("미션·문항 일괄 등록");
  await click("하루 전체 예시");
  await page.getByText(/해당 날짜의 기존 문항 및 본문/).click();
  await click("미션 적용");
  assert.equal(await page.getByLabel("미션 제목").inputValue(),"나도 상품 하나 찾아보기");
  await page.getByText("추가 설정",{exact:true}).click();
  assert.match(await page.getByLabel("단톡방 발송 문구",{exact:true}).inputValue(),/챌린지 링크/);
  assert.match(await page.getByLabel("미션 완료 문구",{exact:true}).inputValue(),/첫 상품 후보/);
  assert.match(await page.getByLabel("글 제목").last().inputValue(),/첫 상품 힌트/);
  const cookie = (await page.context().cookies(base))[0];
  assert.ok(cookie.httpOnly && cookie.secure);
  const patch = (revision, draft) =>
    request("PATCH", JSON.stringify({ revision, draft }), {
      cookie: cookie.name + "=" + cookie.value,
    });
  assert.equal((await patch(1, row.draft)).status, 409);
  assert.equal((await patch(2, { ...row.draft, title: "변경" })).status, 400);
  role = "viewer";
  assert.equal((await patch(2, row.draft)).status, 401);
  role = "marketer";
  await click("D-1");
  await click("초안 저장");
  await page.getByText("저장된 초안",{exact:true}).waitFor();
  assert.match(row.draft.days[3].completion,/첫 상품 후보/);
  await click("다시 불러오기");
  if(!await page.getByLabel("글 본문").isVisible())await page.getByText("추가 설정",{exact:true}).click();
  await page.getByLabel("글 본문").waitFor();
  if(process.env.CHALLENGE_MD){
    await page.getByLabel("챌린지 MD 파일").setInputFiles(process.env.CHALLENGE_MD);
    await click("7일치 적용");
    await click("초안 저장");
    await page.getByText("저장된 초안",{exact:true}).waitFor();
    const imported=snapshot(row.draft,course);
    assert.equal(imported.days.flatMap(d=>d.blocks.filter(b=>b.sourceId)).length,19);
    assert.equal(imported.days[2].blocks.find(b=>b.type==="vote").voteRows.length,5);
    assert.equal(imported.days[4].blocks.find(b=>b.type==="objective").correctIndex,2);
    assert.ok(imported.days.every(d=>d.responseTitle&&d.completionTitle&&d.readings.length>=1));
    console.log("MD imported through browser and saved");
  }
  await click("연동 종료");
  await page.getByText("연동이 종료되었습니다.").waitFor();
  assert.equal((await patch(2, row.draft)).status, 401);
  console.log("Warmup AI browser and session checks passed");
} finally {
  await browser.close();
}
