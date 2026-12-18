/* eslint-disable @typescript-eslint/no-require-imports -- Standalone Playwright fixture. */
const assert = require("node:assert/strict");
const {build} = require("esbuild");
const {chromium} = require(process.env.PLAYWRIGHT_PACKAGE_PATH || "playwright-core");

const origin = "http://supply-search.invalid";
const entryId = "0b000000-0000-4000-8000-000000000009";
const item = {id:entryId,requesterId:"requester",requesterName:"신청표본",assigneeId:"owner",assigneeName:"담당표본",
  itemName:"촬영용 합성 장비",purchaseUrl:null,priceKrw:1234500,purpose:"촬영 테스트",note:"합성 비고",
  reviewedAt:null,purchasedAt:null,version:1,requestedAt:"2026-01-01T16:00:00Z",updatedAt:"2026-01-02T03:00:00Z"};

async function verify() {
  const mocks={
    "@/lib/supply-requests/server":`
      const params=new URLSearchParams(location.search);
      export class SupplyRequestServerError extends Error {}
      export const requireSupplyRequestContext=async()=>({user:{id:params.has("admin")?"admin":"requester"},isAdmin:params.has("admin")});
      export const loadSupplyRequest=async()=>({... ${JSON.stringify(item)},approvalStatus:params.get("status"),purchased:params.has("purchased")});`,
    "next/link":'export default ({children,href,...props})=><a href={href} {...props}>{children}</a>;',
    "next/navigation":'export const useRouter=()=>({push(){},refresh(){}}); export function notFound(){throw Error("not found")} export function redirect(){throw Error("redirect")}',
  };
  const bundle=await build({
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import Page from "./src/app/hr/supplies/[requestId]/page";
      Page({params:Promise.resolve({requestId:location.pathname.split("/").at(-1)})}).then(view=>createRoot(document.getElementById("root")).render(view));`},
    bundle:true,write:false,platform:"browser",format:"esm",jsx:"automatic",
    define:{"process.env.NODE_ENV":JSON.stringify("production"),"process.env":"{}"},
    plugins:[{name:"synthetic-supply-session",setup(b){
      b.onResolve({filter:/.*/},args=>Object.hasOwn(mocks,args.path)?{path:args.path,namespace:"fixture"}:undefined);
      b.onLoad({filter:/.*/,namespace:"fixture"},args=>({contents:mocks[args.path],loader:"jsx",resolveDir:process.cwd()}));
    }}],
  });
  const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"});
  try {
    const page=await browser.newPage(), errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/*",route=>{
      const url=new URL(route.request().url());
      if (url.origin!==origin) return route.abort();
      if (url.pathname==="/bundle.js") return route.fulfill({contentType:"text/javascript",body:bundle.outputFiles[0].text});
      if (url.pathname==="/hr/supplies/"+entryId) return route.fulfill({contentType:"text/html; charset=utf-8",body:'<meta charset="utf-8"><div id="root"></div><script type="module" src="/bundle.js"></script>'});
      return route.abort();
    });
    const detail=origin+"/hr/supplies/"+entryId;
    for (const [query,approval,purchase] of [
      ["status=approved&purchased","승인","구매 완료"],["status=rejected","거부","미구매"],["status=pending&admin","승인 대기","미구매"],
    ]) {
      await page.goto(detail+"?"+query);
      await page.getByRole("heading",{name:item.itemName,exact:true}).waitFor();
      for (const [label,value] of Object.entries({"신청 날짜":"2026. 01. 02.","가격":"1,234,500원","승인 여부":approval,"구매 여부":purchase,
        "신청자":item.requesterName,"담당자":item.assigneeName,"신청 목적":item.purpose,"비고":item.note})) {
        assert.equal(await page.getByText(label,{exact:true}).locator("xpath=following-sibling::dd[1]").innerText(),value);
      }
      assert.equal(await page.locator("form,input,textarea").count(),0);
      assert.equal(await page.getByRole("button",{name:"저장",exact:true}).count(),0);
    }
    await page.goto(detail+"?status=pending");
    assert.equal(await page.getByLabel("비품 이름").inputValue(),item.itemName);
    assert.equal(await page.getByLabel("가격 (원)").inputValue(),"1,234,500");
    assert.equal(await page.getByLabel("신청 목적").inputValue(),item.purpose);
    assert.equal(await page.getByLabel("비고").inputValue(),item.note);
    assert.equal(await page.getByRole("button",{name:"저장",exact:true}).isEnabled(),true);
    assert.equal(await page.locator("form").count(),1);
    assert.deepEqual(errors,[]);
    console.log("비품 상세 페이지 조회 3가지와 신청자의 대기 건 편집 확인");
  } finally {await browser.close();}
}
verify().catch(error=>{console.error(error);process.exitCode=1;});
