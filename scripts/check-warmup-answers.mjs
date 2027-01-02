import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
require("tsx/cjs");
const {
  block,
  template,
  emptyProgress,
} = require("../src/lib/warmup/model.ts");
const campaign = {
  ...template({ name: "테스트", free_webinar_at: "2027-01-01T10:30:00Z" }),
  slug: "test",
  signupLink: "https://www.bizupclass.com/free-courses/test",
  chatLink: "https://bizup.im/test-chat",
  version: 1,
  eventAt: "2027-01-01T10:30:00Z",
};
const quiz = block("quiz", "연습 퀴즈");
const comparison = block("comparison");
const extra = block("question", "자유 질문");
campaign.days[0].responseMessage = "응답 감사합니다.";
campaign.days[0].completionImage = "https://example.org/done.jpg";
campaign.days[0].completion = "첫 상품 후보를 찾으셨네요!";
campaign.days[0].blocks = [
  block("single", "단일 선택"),
  block("multi", "복수 선택"),
  quiz,
  extra,
  comparison,
  block("mission", "미션 완료하기"),
];
const bundle = await build({
  stdin: {
    contents: `
    import {createRoot} from "react-dom/client";
    import {Challenge} from "./src/components/warmup/challenge";
    import {ToastProvider} from "./src/components/ui/toast";
    createRoot(document.body).render(<ToastProvider><Challenge initialDay={7} campaign={${JSON.stringify(campaign)}}/></ToastProvider>);
  `,
    loader: "tsx",
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
});
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || undefined,
  headless: true,
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(8000);
  const sent = [];
  await page.route("**/*", async (route) => {
    const req = route.request();
    if (req.resourceType() === "image")
      return route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"/>'});
    if (req.resourceType() === "document")
      return route.fulfill({ contentType: "text/html", body: "<body></body>" });
    const action = req.postDataJSON();
    if (action.name === "campaign_enter")
      return route.fulfill({ json: { progress: emptyProgress } });
    if (action.name === "response") {
      sent.push(action);
      if (
        action.block === extra.id &&
        sent.filter((a) => a.block === extra.id).length === 1
      )
        return route.fulfill({
          status: 429,
          json: { error: "잠시 후 시도하세요." },
        });
      if (action.block === comparison.id)
        return route.fulfill({ json: { explanation: "비교 해설입니다." } });
      if (action.block === quiz.id)
        return route.fulfill({
          json: { correct: true, explanation: "퀴즈 해설" },
        });
    }
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto("https://example.org/challenge/test/day/7");
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const submit = page.getByRole("button", { name: "응답 제출하기", exact: true });
  const mission = page.getByRole("button", { name: "미션 완료하기" });
  await submit.waitFor();
  assert.equal(await submit.count(), 1);
  assert.equal(await page.locator("fieldset button").count(), 0);
  await page.getByRole("radio").first().check();
  assert.ok(await submit.isDisabled());
  await page.getByRole("checkbox").first().check();
  await page.getByRole("radio", { name: "O", exact: true }).check();
  await page.getByRole("textbox").fill("추가 질문");
  await page.getByRole("cell", {name:"49,900원"}).waitFor();
  await page.getByRole("radio", {name:"경쟁 강도"}).check();
  assert.ok(await submit.isDisabled());
  await page.getByRole("radio", {name:"B",exact:true}).check();
  assert.equal(await page.getByText("강사 해설").count(),0);
  assert.equal(sent.length, 0);
  await submit.click();
  await page.getByText(/정답입니다.*퀴즈 해설/).waitFor();
  assert.ok(await mission.isDisabled());
  await submit.click();
  await page.getByRole("button", { name: "제출 완료" }).waitFor();
  await page.getByText("응답 감사합니다.").waitFor();
  await page.getByText("비교 해설입니다.").waitFor();
  assert.deepEqual(sent.find(a=>a.block===comparison.id).values,["B","경쟁 강도"]);
  assert.equal(sent.length, 6);
  assert.equal(sent[5].block, extra.id);
  assert.ok(await mission.isEnabled());
  await page.getByRole("radio").nth(1).check();
  await submit.click();
  await page.getByRole("button", { name: "제출 완료" }).waitFor();
  assert.equal(sent.length, 7);
  const chat=page.getByRole("link",{name:"카톡방 참여",exact:true});
  assert.equal(await chat.count(),0);
  await mission.click();
  await page.getByRole("heading", { name: "D-7 미션 완료" }).waitFor();
  assert.equal(await page.getByAltText("미션 완료").getAttribute("src"),campaign.days[0].completionImage);
  const signup=page.getByRole("link",{name:"무료특강 신청",exact:true});
  assert.equal(await signup.getAttribute("href"),campaign.signupLink);
  assert.equal(await signup.getAttribute("target"),"_blank");
  assert.equal(await chat.getAttribute("href"),campaign.chatLink);
  assert.equal(await chat.getAttribute("target"),"_blank");
  await page.getByAltText("미션 완료").evaluate(img=>img.decode());
  await page.getByText("첫 상품 후보를 찾으셨네요!").waitFor();
  assert.equal(await page.locator("header").getByText("비즈업클래스").count(),0);
  assert.equal(await page.locator("footer a + p").textContent(),"비즈업클래스");
  assert.equal(await signup.locator("..").getByRole("link").count(),2);
  await page.locator("header").getByRole("button",{name:"챌린지 홈으로 돌아가기"}).click();
  await page.getByRole("heading",{name:campaign.title,exact:true}).waitFor();
  assert.equal(new URL(page.url()).pathname,"/challenge/test");
  console.log(
    "Single submit, validation, quiz, retry, edit and mission passed",
  );
} finally {
  await browser.close();
}
