/* eslint-disable @typescript-eslint/no-require-imports -- Isolated Playwright test. */
const assert=require("node:assert/strict");
const {build}=require("esbuild");
const {chromium}=require(process.env.PLAYWRIGHT_PACKAGE_PATH || "playwright-core");
const origin="http://workday-search.invalid";
const id=n=>"eb400000-0000-4000-8000-"+String(n).padStart(12,"0");
const workspace=id(1), viewer=id(2), owner=id(3), today="2026-12-10";
const tasks=Array.from({length:8},(_,i)=>({id:id(10+i),workspace_id:workspace,title:"검증할 업무 "+i,
  description:"합성 업무 상세 "+i,planned_date:today,status:"open",creator_id:viewer,assignee_id:owner,
  created_at:today+"T01:00:00Z",updated_at:today+"T01:00:00Z",completed_at:null}));
const people=[{id:viewer,name:"조회표본",active:true},{id:owner,name:"담당표본",active:true}];
const reports=[{workspace_id:workspace,user_id:owner,work_date:today,content:"작성자 업무보고 표본",created_at:today+"T01:00:00Z",updated_at:today+"T02:00:00Z"}];

async function verify() {
  const bundle=await build({
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import Page from "./src/app/hr/page";
      Page({searchParams:Promise.resolve(Object.fromEntries(new URLSearchParams(location.search)))}).then(view=>createRoot(document.getElementById("root")).render(view));`},
    bundle:true,write:false,platform:"browser",format:"esm",jsx:"automatic",
    define:{"process.env.NODE_ENV":JSON.stringify("production"),"process.env":"{}"},
    plugins:[{name:"synthetic-hr-session",setup(b){
      b.onResolve({filter:/^@\/lib\/work-tasks\/server$/},args=>({path:args.path,namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},()=>({loader:"js",contents:`
        const board=${JSON.stringify({people,today,tasks,reports})};
        const review={select(){return this},eq(){return this},maybeSingle:async()=>({data:null})};
        export const requireWorkTaskContext=async()=>({user:{id:"${viewer}"},workspaceId:"${workspace}",isSuperAdmin:false,
          admin:{rpc:async(name)=>{if(name!=="read_workday_board") throw Error("Unknown fixture RPC");return {data:board,error:null}},
          from:()=>review}});`}));
    }}],
  });
  const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"});
  try {
    const page=await browser.newPage(), errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/*",route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin) return route.abort();
      if(url.pathname==="/bundle.js") return route.fulfill({contentType:"text/javascript",body:bundle.outputFiles[0].text});
      if(url.pathname==="/hr") return route.fulfill({contentType:"text/html; charset=utf-8",body:'<meta charset="utf-8"><div id="root"></div><script type="module" src="/bundle.js"></script>'});
      return route.abort();
    });
    for(const width of [1280,390]) {
      await page.setViewportSize({width,height:850});
      await page.goto(origin+"/hr");
      await page.getByRole("button",{name:/더보기/}).first().waitFor();
      const hidden=[];
      for(const task of tasks) if (!await page.getByText(task.title,{exact:true}).isVisible()) hidden.push(task);
      assert.equal(tasks.length-hidden.length,5);
      const task=hidden.at(-1);
      await page.goto(origin+"/hr?task="+task.id+"#work-task-"+task.id);
      const target=page.locator("#work-task-"+task.id);
      await target.getByText(task.title,{exact:true}).waitFor();
      assert.equal(await target.getAttribute("aria-current"),"location");
      assert.equal(await page.locator('[aria-current="location"]').count(),1);
      assert.equal(await page.getByRole("button",{name:"접기",exact:true}).getAttribute("aria-expanded"),"true");
      await page.goto(origin+"/hr?report="+owner+"&date="+today+"#work-report-"+owner);
      const report=page.getByRole("region",{name:people[1].name+" 오늘 업무보고"});
      await report.getByText(reports[0].content,{exact:true}).waitFor();
      assert.equal(await report.getAttribute("aria-current"),"location");
      assert.equal(await report.getAttribute("id"),"work-report-"+owner);
      await page.goto(origin+"/hr?report="+owner+"&date=2026-12-09#work-report-"+owner);
      await page.getByText("오늘 업무일지에서 선택한 항목을 찾을 수 없습니다.",{exact:true}).waitFor();
      assert.equal(await page.locator('[aria-current="location"]').count(),0);
    }
    assert.deepEqual(errors,[]);
    console.log("업무일지 검색 카드 자동 펼침과 보고서 선택·이전 날짜 처리 1,280/390px 확인");
  } finally {await browser.close();}
}
verify().catch(error=>{console.error(error);process.exitCode=1;});
