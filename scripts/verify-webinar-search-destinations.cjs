/* eslint-disable @typescript-eslint/no-require-imports -- Standalone Playwright test. */
const assert = require("node:assert/strict");
const {build} = require("esbuild");
const {chromium} = require(process.env.PLAYWRIGHT_PACKAGE_PATH || "playwright-core");

const origin = "http://webinar-search.invalid";
const courseId = "92000000-0000-4000-8000-000000000005";
const destination = "/services/course-operations/"+courseId+"/webinar-messages";
const fresh = {starts_at:null,live_link:"",revision:1};
const state = {course:{id:courseId,name:"합성 강의",instructor_name:"표본강사"},schedules:{webinar:fresh,encore1:fresh,encore2:fresh},
  links:{short:"",chat:"",youtube:"",zoom:""},templates:[],history:[],drafts:{},textDrafts:{},targetCount:0,excluded:0,sample:"표본"};
const moments={six:"6시간 전",morning:"당일 오전 10시",hour:"1시간 전",ten:"10분 전",start:"시작 직후",half:"30분 후",later:"1시간 후",last:"2시간 30분 후",end:"종료 직후"};
const sessions=[
  ["webinar","무료웨비나",["six","hour","ten","start","half","later","last","end"]],
  ["encore1","앵콜 1차",["morning","hour","ten","start","half","later","end"]],
  ["encore2","앵콜 2차",["hour","ten","start","half","end"]],
];

async function verify() {
  const mocks = {
    "@/lib/free-students/server":`export class FreeStudentsError extends Error{}; export const authorizeFreeStudents=async()=>({
      admin:{from:()=>({select:()=>({eq:async()=>({data:[],error:null})})})}});`,
    "@/lib/webinar-messages/server":"export const loadPlanner=async()=>({state:"+JSON.stringify(state)+"});",
    "next/link":'import React from "react"; export default ({children,href})=><a href={href}>{children}</a>;',
    "next/image":'import React from "react"; export default ({src,alt})=><img src={src} alt={alt}/>;',
    "next/navigation":'export function notFound(){throw Error("not found")}; export function redirect(){throw Error("redirect")};',
  };
  const bundle=await build({
    stdin:{resolveDir:process.cwd(),loader:"tsx",contents:`
      import {createRoot} from "react-dom/client";
      import Page from "./src/app/services/course-operations/[courseId]/webinar-messages/page";
      const root=createRoot(document.getElementById("root"));
      async function render(){
        const query=new URLSearchParams(location.search);
        const params=Object.fromEntries([...new Set(query.keys())].map(k=>[k,query.getAll(k).length>1?query.getAll(k):query.get(k)]));
        root.render(await Page({params:Promise.resolve({courseId:"${courseId}"}),searchParams:Promise.resolve(params)}));
      }
      window.navigate=async suffix=>{history.pushState(null,"",location.pathname+suffix); await render()};
      render();`},
    bundle:true,write:false,platform:"browser",format:"esm",jsx:"automatic",
    define:{"process.env.NODE_ENV":JSON.stringify("production"),"process.env":"{}"},
    plugins:[{name:"mock-auth-and-stored-drafts",setup(b){
      b.onResolve({filter:/^(?:@\/lib\/(?:free-students|webinar-messages)\/server|next\/(?:link|image|navigation))$/},args=>({path:args.path,namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},args=>({contents:mocks[args.path],loader:"jsx",resolveDir:process.cwd()}));
    }}],
  });
  const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"});
  try {
    const page=await browser.newPage();
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/*",route=>{
      const url=new URL(route.request().url());
      if (url.origin!==origin) return route.abort();
      if (url.pathname==="/planner.js") return route.fulfill({contentType:"text/javascript",body:bundle.outputFiles[0].text});
      if (url.pathname===destination) return route.fulfill({contentType:"text/html; charset=utf-8",body:'<meta charset=utf-8><div id="root"></div><script type="module" src="/planner.js"></script>'});
      return route.abort();
    });
    await page.goto(origin+destination+"?slot=encore1.ten&channel=text");
    const pressed=(name,exact=true)=>page.getByRole("button",{name,exact,pressed:true});
    const heading=name=>page.getByRole("heading",{name,exact:true});
    await heading("앵콜 1차 · 10분 전").waitFor();
    for (const [key,label,keys] of sessions) {
      for (const moment of keys) {
        for (const [channel,channelLabel] of [["text","문자"],["talk","알림톡"]]) {
          await page.evaluate(suffix=>window.navigate(suffix),"?slot="+key+"."+moment+"&channel="+channel);
          await heading(label+" · "+moments[moment]).waitFor();
          await pressed(label).waitFor();
          await pressed(channelLabel).waitFor();
          assert.equal(await page.locator("button[aria-pressed=true] b").filter({hasText:new RegExp("^"+moments[moment]+"$")}).count(),1);
        }
      }
    }
    for (let day=0;day<=5;day++) {
      const label=day ? "D-"+day+"일" : "D-Day";
      await page.evaluate(suffix=>window.navigate(suffix),"?warmup="+day);
      await heading(label+" 예열 메시지").waitFor();
      await pressed("단톡방 예열 메시지").waitFor();
      await pressed(label,false).waitFor();
    }
    await page.evaluate(()=>window.navigate("?slot=bad&channel=talk&warmup=7"));
    await heading("무료웨비나 · 6시간 전").waitFor();
    await pressed("문자").waitFor();
    assert.deepEqual(errors,[]);
    console.log("20개 발송 시점 × 2개 채널, 6개 예열 날짜, 잘못된 검색 주소 기본 선택 통과");
  } finally {await browser.close();}
}
verify().catch(error=>{console.error(error);process.exitCode=1;});
