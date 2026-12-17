/* eslint-disable @typescript-eslint/no-require-imports -- Isolated Playwright component test. */
const assert = require("node:assert/strict");
const {build} = require("esbuild");
const {chromium} = require(process.env.PLAYWRIGHT_PACKAGE_PATH || "playwright-core");
const origin="http://ad-day-search.invalid", day="2026-04-16", organicId="91000000-0000-4000-8000-000000000020";
const metric={metricDate:day,googleSpend:1234567,googleImpressions:45678,googleClicks:3456,googleAdLeads:123,
  googleLandingLeads:12,metaSpend:7654321,metaImpressions:56789,metaClicks:4567,metaAdLeads:234,metaLandingLeads:23,
  adminCumulativeLeads:0,chatRoomMembers:null,organicLeads:{[organicId]:46}};
const dashboard={course:null,metrics:[{...metric,metricDate:"2026-04-15",googleSpend:999},metric],organicChannels:[
  {id:organicId,name:"자체채널표본",sortOrder:0},{id:"missing",name:"값 없는 채널",sortOrder:1}],totalBudget:0};
const expected={google:["구글","1,234,567원","45,678회","3,456회","123명","12명"],meta:["메타","7,654,321원","56,789회","4,567회","234명","23명"],
  [organicId]:["자체채널표본","—","—","—","—","46명"]};

async function verify() {
  const mocks={
    "next/navigation":"export function notFound(){throw Error('not found')} export function redirect(){throw Error('redirect')}",
    "@/lib/supabase/auth":"export const getAuthenticatedUser=async()=>({id:'fixture'});",
    "@/lib/supabase/server":"export const createClient=async()=>({});",
    "@/lib/course-operations/server":"export const requireCourseOperationsMembership=async()=>({workspace_id:'fixture-ws'});",
    "@/lib/ad-performance/server":"export const loadAdPerformanceDashboard=async()=>("+JSON.stringify(dashboard)+");",
    "@/lib/external-marketing/server":"export const loadExternalMarketingProject=async()=>({dashboard:"+JSON.stringify(dashboard)+",project:{updatedAt:''}});",
    "@/lib/course-webinars/server":"export const loadWebinarRecord=async()=>null;",
    "@/lib/ad-creative/server":"export const loadCreativeData=async()=>null;",
    "@/components/ad-performance/creative-performance":"export const CreativePerformance=()=>null;",
    "@/components/ad-performance/creative-media-summary":"export const CreativeMediaSummary=()=>null;",
    "@/components/ad-performance/ad-performance-dashboard":"export const AdPerformanceDashboard=({dayDetail})=>dayDetail;",
    "@/components/external-marketing/external-marketing-dashboard":"export const ExternalMarketingDashboard=({initialTab,dayDetail})=>initialTab==='performance'?dayDetail:null;",
  };
  const code=await build({
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from 'react-dom/client';
      import Internal from './src/app/services/ad-performance/[dashboardId]/page';
      import External from './src/app/services/external-marketing/[dashboardId]/page';
      const component=location.pathname.startsWith('/services/ad-performance/')?Internal:External;
      const args={params:Promise.resolve({dashboardId:location.pathname.split('/').at(-1)}),searchParams:Promise.resolve(Object.fromEntries(new URLSearchParams(location.search)))};
      component(args).then(view=>createRoot(document.getElementById('root')).render(view));`},
    bundle:true,write:false,platform:"browser",format:"esm",jsx:"automatic",
    define:{"process.env.NODE_ENV":JSON.stringify("production"),"process.env":"{}"},
    plugins:[{name:"synthetic-data-and-page-shells",setup(b){
      b.onResolve({filter:/.*/},args=>Object.hasOwn(mocks,args.path)?{path:args.path,namespace:"fixture"}:undefined);
      b.onLoad({filter:/.*/,namespace:"fixture"},args=>({contents:mocks[args.path],loader:"js",resolveDir:process.cwd()}));
    }}],
  });
  const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"});
  try {
    const page=await browser.newPage(), errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/*",route=>{
      const url=new URL(route.request().url());
      if (url.origin!==origin) return route.abort();
      if (url.pathname==="/day.js") return route.fulfill({contentType:"text/javascript",body:code.outputFiles[0].text});
      if (url.pathname.startsWith("/services/")) return route.fulfill({contentType:"text/html; charset=utf-8",body:'<meta charset="utf-8"><div id="root"></div><script type="module" src="/day.js"></script>'});
      return route.abort();
    });
    for (const path of ["/services/ad-performance/fixture?","/services/external-marketing/fixture?tab=performance&"]) {
      for (const [medium,cells] of Object.entries(expected)) {
        await page.goto(origin+path+"metricDate="+day+"&medium="+medium);
        await page.getByRole("heading",{name:day+" 일별 광고성과",exact:true}).waitFor();
        assert.deepEqual(await page.locator("thead th").allTextContents(),["매체","광고비","노출","클릭","광고 DB","랜딩·오가닉 DB"]);
        assert.deepEqual(await page.locator("tbody tr[aria-current=true][data-state=selected] td").allTextContents(),cells);
        assert.equal(await page.locator("tbody tr").count(),3);
      }
      await page.goto(origin+path+"metricDate=2026-04-17&medium=google");
      await page.getByText("해당 날짜에 저장된 광고성과가 없습니다.",{exact:true}).waitFor();
      assert.equal(await page.locator("table").count(),0);
    }
    assert.deepEqual(errors,[]);
    console.log("내부·외부 광고 페이지에서 선택한 매체 3종과 빈 날짜, 원본 숫자 표시 확인");
  } finally {await browser.close();}
}
verify().catch(error=>{console.error(error);process.exitCode=1;});
