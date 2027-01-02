import { createRequire } from "node:module";
const require=createRequire(import.meta.url);
require("tsx/cjs");
const {fullLetterSchema}=require("../src/lib/email-nurturing/full-letter.ts");
import { build } from "esbuild";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const bundle = await build({
  stdin: {
    contents:
      'import {createRoot} from "react-dom/client"; import {Manager} from "./src/app/services/email-nurturing/manager"; createRoot(document.body).render(<Manager courses={[{id:"example",label:"테스트 강의"},{id:"other",label:"두 번째 강의"}]}/>);',
    loader: "tsx",
    resolveDir: process.cwd(),
  },
  outdir: "out",
  write: false,
  bundle: true,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
});
const browser = await chromium.launch({
  headless: true,
  channel: process.env.CHROME_CHANNEL || undefined,
});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const data = {
    testEmail: "admin@example.org",
    live: true, configured: true,
    course: {
      id: "example",
      name: "테스트 강의",
      free_webinar_at: "2027-01-07T10:30:00Z",
    },
    settings: { paused: true, chat: "", application: "" },
    people: [
      {
        email: "test@example.org",
        username: "테스트",
        eligible: true,
        consent: true,
      },
    ],
    templates: [{
      id: "old", draft_schedule: { step: "welcome", days: 0, time: "10:00:00" },
      content: { subject: "기존 소개", preview: "소개 문구", body: "옛 본문" },
    }],
    campaigns: [],
    jobs: [
      {
        id: "job",
        email: "test@example.org",
        template_id: "draft",
        content_title: "원래 제목",
        sent_subject: "실제 발송 제목",
        status: "delivered",
        campaign_id: "campaign",
        sent_at: "2026-12-22T00:00:00Z",
        due: "2026-12-22T00:00:00Z",
      },
    ],
    events: [{id:"bounce", job_id:"job", kind:"bounced", occurred_at:"2026-12-22T00:01:00Z", link:null}],
    sales: {
      gross: 0,
      cancel: 0,
      refund: 0,
      net: 0,
      buyers: 0,
      unmatched: 0,
      after: 0,
      opened: 0,
      clicked: 0,
      silent: 0,
      tracked: 0,
      counts: { after: 0, opened: 0, clicked: 0, silent: 0, tracked: 0 },
    },
  };
  await page.route("**/*", async (route) => {
    const req = route.request();
    if (req.resourceType() === "document")
      return route.fulfill({
        contentType: "text/html",
        body: "<html lang='ko'><body></body></html>",
      });
    if (req.url().endsWith("?job=job"))
      return route.fulfill({ json: { sent_body: "보관된 본문" } });
    if (req.method() === "GET" && req.url().endsWith("/other"))
      return route.fulfill({json:{...data,course:{...data.course,id:"other"},settings:{paused:true,chat:"",application:""}}});
    if (req.method() === "GET") return route.fulfill({ json: data });
    const body = req.postDataJSON();
    if (body.action==="settings") {
      data.settings={...data.settings,paused:body.paused,chat:body.chat,application:body.application,
        ...(body.highlight_color ? {highlight_color:body.highlight_color,button_color:body.button_color} : {}),
        ...(body.sync === undefined ? {} : {sync_by:body.sync?"tester":null})};
      return route.fulfill({json:{ok:true}});
    }
    if (body.action==="import-md") {
      const {importNurtureMarkdown}=require("../src/lib/email-nurturing/markdown-import.ts");
      const {drafts}=importNurtureMarkdown(body.source,data.course.free_webinar_at,body.versions);
      return route.fulfill({json:{templates:drafts.map(({content,schedule},i)=>({id:"md-"+i,content,draft_schedule:schedule}))}});
    }
    if (body.action==="letters")return route.fulfill({json:{letters:[]}});
    if (body.action==="save-letter") {
      fullLetterSchema.parse(body.draft);
      assert.equal(body.draft.content.find(b=>b.content.type==="table").content.content[0].content[2].attrs.ink,"#d6f25b");
      return route.fulfill({json:{id:"001",updated_at:new Date().toISOString()}});
    }
    if (body.action==="publish-letter")return route.fulfill({json:{id:"001",updated_at:new Date().toISOString()}});
    if (body.action === "save") {
      if (body.schedule) {
        const template = { id: body.id || "new-welcome", content: body.content, draft_schedule: body.schedule };
        data.templates.unshift(template);
        return route.fulfill({ json: { id: template.id, template } });
      }
      data.templates.push({ id: "draft", content: body.content });
      return route.fulfill({ json: { id: "draft" } });
    }
    if (body.action === "test") return route.fulfill({json:{ok:true}});
    if (body.action === "approve") {
      assert.equal(body.step,"15");
      data.campaigns.push({step:body.step,days:body.days,at_time:body.time,activated:"2027-01-01T00:00:00Z",enabled:true});
      return route.fulfill({json:{ok:true}});
    }
    if (body.action === "preview")
      return route.fulfill({
        json: { html: "<p>확인</p>", subject: body.content.subject },
      });
    errors.push("unexpected request");
    return route.abort();
  });
  await page.addInitScript(()=>{window.process={env:{NODE_ENV:"production"}};});
  await page.goto("https://mock.invalid/");
  for (const file of bundle.outputFiles)
    if (file.path.endsWith(".css"))
      await page.addStyleTag({ content: file.text });
  for (const file of bundle.outputFiles)
    if (file.path.endsWith(".js"))
      await page.addScriptTag({ content: file.text });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const original = data.people;
  data.people = [{username:"미동의",email:"missing@example.org",eligible:false,reason:"동의 미확인"}];
  await button("수동발송").waitFor();
  const summary = page.getByRole("region",{name:"이메일 발송 요약"});
  await summary.getByText("전체 발송",{exact:true}).waitFor();
  await summary.getByText("반송 도메인 TOP 5",{exact:true}).waitFor();
  const top = summary.getByRole("listitem").filter({hasText:"example.org"});
  await top.getByText("1통",{exact:true}).waitFor();
  assert.equal(await summary.getByText("1통",{exact:true}).count(),4);
  await summary.getByText("예약 취소",{exact:true}).waitFor();
  assert.equal(await page.getByRole("combobox",{name:"강의 연결"}).count(),0);
  assert.equal(await button("새로고침").count(),0);
  const header = page.locator("header").filter({has:button("옵션")});
  await header.getByText("자동 발송 재개").click();
  await header.getByText("자동 발송 일시정지").click();
  await header.getByText("자동 발송 재개").waitFor();
  assert.equal(await button("MD 일괄 등록").count(),0);
  await button("옵션").click();
  await button("MD 일괄 등록").waitFor();
  await page.getByText("전체 이메일 순차 테스트",{exact:true}).click();
  await page.getByText("resumet@gmail.com",{exact:true}).waitFor();
  assert.ok(await button("전체 1통 테스트 발송").isEnabled());
  page.once("dialog",dialog=>dialog.dismiss());
  await button("전체 1통 테스트 발송").click();
  const highlight = page.getByLabel("강조색", {exact:true});
  const color = page.getByLabel("버튼색", {exact:true});
  assert.equal(await highlight.inputValue(),"#ffd09a");
  assert.equal(await color.inputValue(),"#d6f25b");
  await highlight.fill("#fedcaa");
  await page.getByLabel("버튼색 코드").fill("2653bc");
  assert.equal(await color.inputValue(),"#2653bc");
  assert.equal(await page.getByLabel("강의 연결").inputValue(),"example");
  await page.getByLabel("무료 단톡방",{exact:true}).fill("https://example.org/chat");
  await page.getByLabel("신청 정보 확인 주소").fill("https://example.org/apply");
  await page.getByText("무료 신청자 명단 자동 갱신",{exact:false}).first().click();
  await button("옵션 저장").click();
  await button("수동발송").click();
  await page.getByText("동의 미확인",{exact:true}).waitFor();
  await button("직접 선택").click();
  assert.ok(await page.getByLabel("미동의 수신").isDisabled());
  assert.ok(await button("검색 결과 추가").isDisabled());
  await page.getByLabel("수신자 검색").fill("another@example.org");
  await page.getByText(/신청자 명단에 일치하는 사람이 없습니다/).waitFor();
  await page.getByText("수신거부 테스트",{exact:true}).click();
  await page.getByLabel("테스트 수신 주소").fill("another@example.org");
  assert.ok(await button("테스트 메일 보내기").isDisabled());
  data.people = original;
  await button("대시보드").click();
  await button("옵션").click();
  assert.equal(await page.getByLabel("무료 단톡방",{exact:true}).inputValue(),"https://example.org/chat");
  assert.ok(await page.getByRole("switch").isChecked());
  assert.equal(await highlight.inputValue(),"#fedcaa");
  assert.equal(await color.inputValue(),"#2653bc");
  page.once("dialog",d=>d.accept());
  await page.getByLabel("강의 연결").selectOption("other");
  await page.waitForFunction(()=>document.getElementById("버튼색")?.value==="#d6f25b");
  assert.equal(await highlight.inputValue(),"#ffd09a");
  page.once("dialog",d=>d.accept());
  await page.getByLabel("강의 연결").selectOption("example");
  await page.waitForFunction(()=>document.getElementById("버튼색")?.value==="#2653bc");
  await page.getByText("무료 신청자 명단 자동 갱신",{exact:false}).first().click();
  await button("옵션 저장").click();
  await button("원래 제목").click();
  await button("미열람 1명").click();
  await button("발송 가능 1명에게 다시 쓰기").click();
  assert.ok(await page.getByLabel("테스트 수신",{exact:true}).isChecked());
  await button("신청자").click();
  await page.getByLabel("테스트 선택").check();
  await button("선택한 1명에게 메일 작성").click();
  assert.ok(await page.getByLabel("테스트 수신",{exact:true}).isChecked());
  await button("신청자").click();
  await button("테스트").click();
  await page.getByText("테스트 · 발송 1건 · 열람 0건 · 클릭 0건").waitFor();
  await page.getByPlaceholder("이메일", { exact: true }).waitFor();
  await page.getByText("실제 발송 제목").click();
  await page.getByText("보관된 본문").waitFor();
  await button("수동발송").click();
  await page.getByLabel("제목", { exact: true }).fill("테스트 강의 신청 안내");
  assert.equal(await button("group_chat_link").isVisible(),false);
  await page.getByText("변수 및 블록 구성",{exact:true}).click();
  await button("group_chat_link").click();
  assert.equal(
    await page.locator("textarea").inputValue(),
    "{{group_chat_link}}",
  );
  const manual = page.getByRole("navigation", {name:"수동발송 콘텐츠"});
  await page.frameLocator("iframe").getByText("확인").waitFor();
  await button("저장").click();
  const savedMail = manual.getByRole("button", {name:/테스트 강의 신청 안내/});
  await savedMail.waitFor();
  await manual.getByText("새 메일 작성").click();
  assert.equal(await page.locator("textarea").inputValue(), "");
  await page.locator("textarea").fill("작성 중인 메일");
  await savedMail.click();
  assert.equal(await page.locator("textarea").inputValue(), "{{group_chat_link}}");
  await manual.getByText("새 메일 작성").click();
  assert.equal(await page.locator("textarea").inputValue(), "작성 중인 메일");
  await savedMail.click();
  assert.equal(await button("미리보기").count(), 0);
  assert.equal(await button("복제").count(), 0);
  await button("모바일").click();
  await page.frameLocator("iframe").getByText("확인").waitFor();
  assert.ok(await button("즉시 발송").isDisabled());
  await button("자동 발송").click();
  const stages = page.getByRole("navigation",{name:"자동 발송 일정"});
  assert.equal(await stages.getByRole("button").count(), 9);
  assert.equal(await page.getByText(/강의 일정 수정/).count(),0);
  assert.equal(await button("MD 일괄 등록").count(),0);
  const dateCard = page.getByText("웨비나 일시 · 한국 시간").locator("..");
  assert.match(await dateCard.innerText(),/2027-01-07.*목[\s\S]*저녁 7시 30분/);
  for(const width of [390,1280]){
    await page.setViewportSize({width,height:820});
    const card=await dateCard.boundingBox(), first=await stages.getByRole("button").first().boundingBox();
    assert.ok(card.y+card.height <= first.y && Math.abs(card.x-first.x)<2);
  }
  await stages.getByText("웰컴", {exact:true}).click();
  assert.equal(await button("미리보기").count(), 0);
  assert.equal(await button("복제").count(), 0);
  const delay = page.getByLabel("웰컴 발송 지연 시간");
  assert.equal(await delay.inputValue(), "10");
  assert.equal(await button("기존 신청 안내를 웰컴 초안으로 복사").count(),0);
  assert.equal(await page.getByLabel("저장한 콘텐츠").count(),0);
  assert.equal((await delay.boundingBox()).width,72);
  assert.equal(await page.getByLabel("이메일 본문").inputValue(),"");
  await delay.fill("1200");
  assert.equal(await delay.inputValue(), "1,200");
  await stages.getByText("즉시", {exact:true}).click();
  await stages.getByText("웰컴", {exact:true}).click();
  assert.equal(await delay.inputValue(), "1,200");
  await page.getByLabel("제목", { exact: true }).fill("웰컴 제목");
  assert.equal(await button("단톡방 버튼").isVisible(),false);
  await page.getByText("변수 및 블록 구성",{exact:true}).click();
  await button("단톡방 버튼").click();
  await Promise.all([
    page.waitForResponse(r=>r.request().method()==="POST" && r.request().postDataJSON().action==="save"),
    button("저장").click(),
  ]);
  assert.equal(data.templates[0].draft_schedule.delayMinutes, 1200);
  assert.equal(data.templates[0].draft_schedule.step, "welcome_nurture");
  assert.ok(data.templates[0].content.body.includes("{{group_chat_link}}"));
  assert.equal(data.templates.find(t => t.id === "old").content.subject, "기존 소개");
  assert.equal(await button("단계 저장 및 활성화").isDisabled(), true);
  await stages.getByText("즉시", {exact:true}).click();
  assert.equal(await button("유튜브 영상 · MP4").count(), 0);
  assert.equal(await button("기본 안내문 복원").count(),0);
  await page.getByLabel("제목", { exact: true }).fill("무료특강 신청 안내");
  await page.getByLabel("미리보기 문구").fill("강의 일정");
  await page.getByLabel("이메일 본문").fill("https://example.org/offer");
  assert.ok(await button("저장").isDisabled());
  await page.getByLabel("이메일 본문").fill("신청이 완료되었습니다.");
  await button("신청 정보 링크").click();
  await Promise.all([
    page.waitForResponse(r => r.request().method() === "POST" && r.request().postDataJSON().action === "save"),
    button("저장").click(),
  ]);
  assert.equal(data.templates[0].id, "old");
  assert.equal(data.templates[0].draft_schedule.step, "welcome");
  assert.ok(data.templates[0].content.body.includes("{{application_link}}"));
  assert.ok(await button("단계 저장 및 활성화").isDisabled());
  assert.equal(await stages.getByText(/^D-(10|12)$/).count(), 0);
  await stages.getByText("D-Day 오전 10시", {exact:true}).click();
  await page.getByText(/2027-01-07 10:00/).waitFor();
  await stages.getByText("D-Day 오후 7시", {exact:true}).click();
  await page.getByText(/2027-01-07 19:00/).waitFor();
  assert.equal(await button("AI 연동").count(),0);
  await stages.getByText("D-15",{exact:true}).click();
  assert.equal(await page.getByLabel("며칠 전").inputValue(), "15");
  await page.getByText(/2026-12-23 10:00/).waitFor();
  assert.equal(await page.getByLabel("저장한 콘텐츠").count(),0);
  await page.getByLabel("제목",{exact:true}).fill("작성 중인 제목");
  await stages.getByText("D-7",{exact:true}).click();
  await stages.getByText("D-15",{exact:true}).click();
  assert.equal(await page.getByLabel("제목",{exact:true}).inputValue(),"작성 중인 제목");
  await button("자료집 양식").click();
  await page.getByLabel("자료집 링크").fill("https://example.org/guide.pdf");
  await button("본문에 양식 넣기").click();
  const guide = await page.getByLabel("이메일 본문").inputValue();
  assert.match(guide, /## 📖 프리랜서/);
  assert.ok(guide.includes("  [19쪽](https://example.org/guide.pdf#page=19)"));
  assert.ok(guide.includes("[버튼:자료집 이어서 보기 →]"));
  for (const label of ["체크리스트", "강의 일정 상자", "참여 혜택 상자"]) await button(label).click();
  const blocks = await page.getByLabel("이메일 본문").inputValue();
  assert.ok(blocks.includes("✅ 첫 번째 항목") && blocks.includes("📅 {{webinar_date}} {{webinar_time}}") && blocks.includes("[혜택]"));
  await button("일정 + 혜택").click();
  await page.getByLabel("강의 일정 제목").fill("AI 시대 살아남는 프리랜서\n차별화·수익화 전략");
  await page.getByLabel("① 신청 혜택").fill("실행 체크리스트");
  await page.getByLabel("② 끝까지 참여 혜택").fill("특강 요약 자료집 PDF");
  await button("두 상자 본문에 넣기").click();
  const combined = await page.getByLabel("이메일 본문").inputValue();
  assert.ok(combined.includes("**〈AI 시대 살아남는 프리랜서**\n**차별화·수익화 전략〉**"));
  assert.ok(combined.includes("[/상자]\n[혜택]") && combined.includes("**① 신청 혜택:** 실행 체크리스트"));
  assert.ok(combined.includes("[버튼:무료강의 단톡방에서 만나기]({{group_chat_link}})"));
  assert.equal(await page.getByLabel("무료강의 단톡방에서 만나기 버튼 색상").first().inputValue(),"#2653bc");
  await page.getByLabel("무료강의 단톡방에서 만나기 버튼 색상").first().fill("#123456");
  assert.ok((await page.getByLabel("이메일 본문").inputValue()).includes("[버튼#123456:무료강의"));
  await button("무료강의 단톡방에서 만나기 강의 기본색 적용").click();
  assert.ok(!(await page.getByLabel("이메일 본문").inputValue()).includes("[버튼#123456:"));
  await button("옵션").click();
  await button("기본색 복원").click();
  await button("옵션 저장").click();
  await page.waitForFunction(()=>document.querySelector('input[aria-label="무료강의 단톡방에서 만나기 버튼 색상"]')?.value==="#d6f25b");
  assert.equal(await page.getByLabel("이메일 본문").inputValue(),combined);
  await button("비포·애프터").click();
  await page.getByLabel("BEFORE",{exact:true}).fill("이전");
  await page.getByLabel("AFTER",{exact:true}).fill("이후");
  await button("본문에 추가").click();
  await button("질문 카드").click();
  await page.getByLabel("질문 목록").fill("첫 번째?\n두 번째?");
  await button("본문에 추가").click();
  await button("레터 전체 읽기").click();
  await page.getByPlaceholder("https://www.bizupclass.com/free-courses/…").fill("https://www.bizupclass.com/free-courses/12345678-1234-4234-8234-123456789abc");
  await page.getByLabel("문서 제목").fill("실행 결과");
  await page.locator(".tt-shell").getByText("성과표",{exact:true}).click();
  await page.locator(".tt-shell td").first().click();
  await page.getByLabel("셀 배경색").fill("#ff0011");
  await page.locator(".tt-shell .tt-primary").click();
  await button("공개하기").waitFor();
  page.once("dialog",dialog=>dialog.accept());
  await button("공개하기").click();
  await button("메일에 전체 읽기 버튼 넣기").click();
  assert.ok((await page.getByLabel("이메일 본문").inputValue()).includes("/public/letters/001?src=email"));
  assert.deepEqual(errors, []);
  await page.clock.setFixedTime(new Date("2027-01-01T00:00:00Z"));
  await stages.getByText("D-15",{exact:true}).click();
  await page.getByLabel("제목",{exact:true}).fill("지난 단계");
  await page.getByLabel("이메일 본문").fill("지난 일정 안내");
  await button("저장").click();
  await button("테스트 발송 · admin@example.org").click();
  let confirmation;
  page.once("dialog",dialog=>{ confirmation=dialog.message(); return dialog.accept(); });
  await button("단계 저장 및 활성화").click();
  assert.match(confirmation,/소급 발송되지 않습니다/);
  await stages.getByText("활성 · 시각 경과").waitFor();
  assert.ok(data.settings.paused);
  assert.deepEqual(errors,[]);
  if(process.env.EMAIL_MD){
    if(!await stages.isVisible())await button("자동 발송").click();
    await button("옵션").click();
    await page.getByLabel("이메일 육성 MD 파일").setInputFiles(process.env.EMAIL_MD);
    await button("초안 9개 저장").click();
    await button("옵션 저장").waitFor();
    await page.keyboard.press("Escape");
    await stages.getByText("즉시",{exact:true}).click();
    await page.waitForFunction(()=>document.querySelector("textarea")?.value.includes("[일정]"));
    await stages.getByText("웰컴",{exact:true}).click();
    assert.equal(await delay.inputValue(),"30");
    assert.ok((await page.getByLabel("이메일 본문").inputValue()).includes("[비교]"));
    assert.deepEqual(errors,[]);
  }
  console.log("관리자 화면 모의 동작 검증 통과");
} finally {
  await browser.close();
}
