/* eslint-disable @typescript-eslint/no-require-imports -- Standalone Playwright regression. */
// Run from the repository root with node scripts/verify-roster-search-destinations.cjs.
const assert = require("node:assert/strict");
const { build } = require("esbuild");
const { chromium } = require(process.env.PLAYWRIGHT_PACKAGE_PATH || "playwright-core");

const id = n => "00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const origin = "http://roster.invalid";
const path = "/services/course-operations/students-settlements/"+id(1)+"?tab=paid-students";
const refundId = id(151), partialId = id(251);
function row(n,name,extra = {}) {
  return {id:id(n),sourceRowNumber:n,normalizedPhone:"",groupChatJoined:false,isDuplicate:false,isManuallyAdded:false,
    isExtraParticipant:false,memo:"",values:{customerName:name,courseName:"검증 강의",optionName:"기본",source:"테스트",
      referrer:"",adMedia:"",email:"",phone:"",paymentAmount:"100",...extra}};
}
const rows = [
  row(50,"선택유지표본"),
  ...Array.from({length:51},(_,i)=>row(101+i,"전액환불표본"+(i+1),{refundedAt:"2026-12-01"})),
  ...Array.from({length:51},(_,i)=>row(201+i,"부분환불표본"+(i+1),{partialRefunded:true,refundAmount:"100"})),
];

async function verify() {
  const bundle = await build({
    stdin:{resolveDir:process.cwd(),loader:"tsx",contents:`
      import React from "react";
      import {createRoot} from "react-dom/client";
      import {RosterDetailClient} from "./src/components/jobs/roster-detail-client";
      createRoot(document.querySelector("main")).render(<RosterDetailClient paidRoster jobId="${id(2)}" shareCourseId="${id(1)}"
        jobName="테스트 명단" jobVersion={1} jobStatus="active" defaultCourseName="검증 강의" rows={${JSON.stringify(rows)}}
        messageHistory={[]} linkedCourseOptionInvites={[]} hasLinkedCourse currentUserId="검증" currentUserEmail="" notes={[]} />);
    `},
    bundle:true,write:false,platform:"browser",format:"esm",jsx:"automatic",
    define:{"process.env.NODE_ENV":JSON.stringify("production"),"process.env":"{}"},
    plugins:[{name:"next-navigation-fixture",setup(b) {
      b.onResolve({filter:/^next\/(link|navigation)$/},args=>({path:args.path,namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},args=>({loader:"jsx",resolveDir:process.cwd(),contents:args.path==="next/link"
        ? 'import React from "react"; export default function Link({href,children}) { return <a href={href}>{children}</a>; }'
        : "export const useRouter = () => ({refresh(){},push(){},replace(){}});"}));
    }}],
  });
  const browser = await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror",error=>errors.push(error.message));
    page.setDefaultTimeout(20000);
    await page.route("**/*",route=>{
      const url = new URL(route.request().url());
      if (url.origin!==origin) return route.abort();
      if (url.pathname==="/fixture.js") return route.fulfill({contentType:"text/javascript",body:bundle.outputFiles[0].text});
      if (url.pathname+url.search===path) return route.fulfill({contentType:"text/html; charset=utf-8",
        body:`<meta charset=utf-8><a id="refund" href="#enrollment-${refundId}">전액환불 검색 결과</a>
          <a id="partial" href="#enrollment-${partialId}">부분환불 검색 결과</a><main></main><script type="module" src="/fixture.js"></script>`});
      return route.abort();
    });
    const selection = page.getByRole("checkbox",{name:"선택유지표본 선택",exact:true});
    async function checkSection(target,title) {
      const targetRow = page.locator("#enrollment-"+target);
      await targetRow.waitFor({state:"visible"});
      const section = targetRow.locator("xpath=ancestor::details[1]");
      assert.equal(await section.evaluate(d=>d.open),true);
      assert.ok((await section.locator("summary").innerText()).startsWith(title));
      assert.ok(await section.getByText("2 / 2",{exact:true}).isVisible());
      assert.equal(await section.locator("tbody tr").count(),1);
    }
    try {
      await page.goto(origin+path);
      await selection.click();
      for (const [link,target,title] of [["refund",refundId,"환불자 명단"],["partial",partialId,"부분환불자"]]) {
        await page.locator("#"+link).click();
        await checkSection(target,title);
        assert.equal(await selection.isChecked(),true);
      }
      await page.reload();
      await checkSection(partialId,"부분환불자");
      assert.deepEqual(errors,[]);
    } catch (error) {
      if (errors.length) throw new Error(errors.join("\n"),{cause:error});
      throw error;
    }
    console.log("실제 유료 명단에서 전액·부분환불 검색 행의 2페이지 이동과 기존 선택 유지, 직접 진입을 확인했습니다.");
  } finally { await browser.close(); }
}
verify().catch(error=>{console.error(error); process.exitCode=1;});
