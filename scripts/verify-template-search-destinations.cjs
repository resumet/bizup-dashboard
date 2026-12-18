/* eslint-disable @typescript-eslint/no-require-imports -- Browser fixture for search links. */
const assert=require("node:assert/strict");
const {createHash}=require("node:crypto");
const {build}=require("esbuild");
const {chromium}=require(process.env.PLAYWRIGHT_PACKAGE_PATH || "playwright-core");
const origin="http://template-search.invalid", path="/services/message-automation/templates";
const ws="aea10000-0000-4000-8000-000000000001",first="aea10000-0000-4000-8000-000000000002",denied="aea10000-0000-4000-8000-000000000003";
const hash=s=>createHash("sha256").update(s,"utf8").digest("hex");
const globalId="공통/안내 🚀",localId="소속전용";
const rows=[[globalId,"공통 안내",null],[localId,"소속 전용",ws]].map(([id,name,workspace_id])=>({
  id,name,workspace_id,send_type:"at",template_code:"SAMPLE",is_system:workspace_id===null,
  applicant_variable:"신청자",course_variable:"강의",variable_names:["신청자"],created_at:"2026-12-01T04:00:00Z",
}));
const preview=(template_id,workspace_id,body)=>({template_id,workspace_id,body});
const previews=[preview(globalId,ws,"선택한 소속의 본문"),preview(globalId,first,"기본 소속의 본문"),preview(localId,ws,"전용 양식 본문")];
const destination=(id,workspace)=>path+"?template="+hash(id)+"&workspace="+workspace+"#selected-template-preview";
const pageId=n=>"fixture-"+String(n).padStart(4,"0");
const deepIds=[pageId(750),pageId(1001)];

async function verify() {
  const mocks={
    "server-only":"",
    "node:crypto":`const known=${JSON.stringify(Object.fromEntries([...rows.map(row=>row.id),...deepIds].map(id=>[id,hash(id)])))};export const createHash=()=>({update:id=>({digest:()=>known[id]})});`,
    "next/navigation":'export const useRouter=()=>({push(){},back(){},refresh(){}});export const redirect=()=>{throw Error("redirect")}',
    "next/link":'export default ({href,children,...props})=><a href={href} {...props}>{children}</a>;',
    "@/lib/supabase/auth":'export const getAuthenticatedUser=async()=>({id:"test-user"});',
    "@/lib/supabase/server":`
      const tables={message_templates:${JSON.stringify(rows)},message_template_previews:${JSON.stringify(previews)},
        workspace_members:[{user_id:"test-user",workspace_id:"${first}"},{user_id:"test-user",workspace_id:"${ws}"}]};
      const paged=${JSON.stringify(deepIds.map(hash))}.includes(new URLSearchParams(location.search).get("template"));
      if(paged){
        for(let i=1002;i>=1;i--){
          const id="fixture-"+String(i).padStart(4,"0");
          tables.message_templates.push({...tables.message_templates[1],id,name:"분할 양식 "+i});
          tables.message_template_previews.push({template_id:id,workspace_id:"${ws}",body:"분할 본문 "+i});
        }
      }
      window.ranges=[];
      window.snapshot=()=>tables.message_template_previews;
      export async function createClient(){return {from(table){
        let rows=tables[table],start=0,n=1000;const sort=[];
        const query={select(){return this},order(key,options){sort.push([key,options?.ascending!==false]);return this},eq(k,v){rows=rows.filter(r=>r[k]===v);return this},
          range(from,to){start=from;n=to-from+1;window.ranges.push({table,from,to,keys:sort.map(([key])=>key)});return this},
          or(v){const ws=v.split("workspace_id.eq.")[1]; rows=rows.filter(r=>r.workspace_id===null||r.workspace_id===ws);return this},
          limit(limit){n=limit;return this},maybeSingle:async()=>({data:rows[0]??null,error:null}),
          async upsert(row){const i=tables[table].findIndex(r=>r.template_id===row.template_id&&r.workspace_id===row.workspace_id);
            if(i<0) tables[table].push(row); else tables[table][i]=row;return {error:null}},
          then(resolve,reject){
            const sorted=rows.slice().sort((a,b)=>{for(const [key,asc] of sort)if(a[key]!==b[key])return (a[key]>b[key]?1:-1)*(asc?1:-1);return 0});
            return Promise.resolve({data:sorted.slice(start,start+n),error:null}).then(resolve,reject)}};return query}}}`,
  };
  const bundle=await build({
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import Page from "./src/app/services/message-automation/templates/page";
      import {GET,PATCH} from "./src/app/api/message-templates/[templateId]/preview/route";
      window.apiCalls=[];
      window.fetch=async(input,init)=>{const url=new URL(input,location.origin);const method=init?.method??"GET";
        const parts=url.pathname.match(/^\\/api\\/message-templates\\/([^/]+)\\/preview$/);
        if(!parts) throw Error("unexpected endpoint");
        window.apiCalls.push({method,url:url.toString()});
        return await (method==="GET"?GET:PATCH)(new Request(url,init),{params:Promise.resolve({templateId:decodeURIComponent(parts[1])})})};
      Page({searchParams:Promise.resolve(Object.fromEntries(new URLSearchParams(location.search)))}).then(page=>createRoot(document.getElementById("root")).render(page));`},
    bundle:true,write:false,platform:"browser",format:"esm",jsx:"automatic",
    define:{"process.env.NODE_ENV":JSON.stringify("production"),"process.env":"{}"},
    plugins:[{name:"fixture-membership-and-storage",setup(b){
      b.onResolve({filter:/.*/},args=>Object.hasOwn(mocks,args.path)?{path:args.path,namespace:"fixture"}:undefined);
      b.onLoad({filter:/.*/,namespace:"fixture"},args=>({contents:mocks[args.path],loader:"jsx",resolveDir:process.cwd()}));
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
      if(url.pathname===path) return route.fulfill({contentType:"text/html; charset=utf-8",body:'<meta charset="utf-8"><div id="root"></div><script type="module" src="/bundle.js"></script>'});
      return route.abort();
    });
    for(const width of [1280,390]){
      await page.setViewportSize({width,height:900});
      await page.goto(origin+destination(globalId,ws));
      const pane=page.locator("#selected-template-preview");
      await pane.getByText("선택한 소속의 본문",{exact:true}).waitFor();
      assert.equal(await pane.getByText("기본 소속의 본문",{exact:true}).count(),0);
      await pane.getByRole("button",{name:"미리보기 본문 설정"}).click();
      const body=page.getByRole("dialog").getByLabel("템플릿 본문");
      await body.waitFor();
      await page.waitForFunction(()=>document.querySelector('textarea[id^="preview-body-"]')?.value==="선택한 소속의 본문");
      await body.fill("수정한 소속의 본문");
      await page.getByRole("dialog").getByRole("button",{name:"저장",exact:true}).click();
      await pane.getByText("수정한 소속의 본문",{exact:true}).waitFor();
      const proof=await page.evaluate(()=>({calls:window.apiCalls,rows:window.snapshot()}));
      assert.deepEqual(proof.calls.map(c=>c.method),["GET","PATCH"]);
      for(const c of proof.calls) assert.equal(new URL(c.url).searchParams.get("workspace"),ws);
      assert.equal(proof.rows.find(r=>r.workspace_id===first && r.template_id===globalId).body,"기본 소속의 본문");
      assert.equal(proof.rows.find(r=>r.workspace_id===ws && r.template_id===globalId).body,"수정한 소속의 본문");
      await page.goto(origin+path);
      await pane.getByText(/템플릿 카드를 선택하면/).waitFor();
      await page.getByRole("button",{name:rows[0].name,exact:true}).click();
      await pane.getByText("기본 소속의 본문",{exact:true}).waitFor();
      await page.goto(origin+destination(localId,first));
      await page.getByRole("status").filter({hasText:/찾을 수 없|열 수 없/}).waitFor();
      assert.equal(await page.getByText("전용 양식 본문",{exact:true}).count(),0);
      await page.goto(origin+destination("deleted",ws));
      await page.getByRole("status").filter({hasText:/찾을 수 없|열 수 없/}).waitFor();
      await page.goto(origin+destination(globalId,denied));
      await page.getByText("이 워크스페이스의 템플릿을 열 수 없습니다.",{exact:true}).waitFor();
      assert.equal(await pane.count(),0);
    }
    for(const number of [750,1001]){
      await page.goto(origin+destination(pageId(number),ws));
      await page.locator("#selected-template-preview").getByText("분할 본문 "+number,{exact:true}).waitFor();
      const ranges=await page.evaluate(()=>window.ranges);
      for(const [table,key] of [["message_templates","id"],["message_template_previews","template_id"]]){
        const pages=ranges.filter(r=>r.table===table);
        assert.deepEqual(pages.map(r=>[r.from,r.to]),[[0,499],[500,999],[1000,1499]]);
        assert.ok(pages.every(r=>r.keys.includes(key)),table);
      }
    }
    assert.deepEqual(errors,[]);
    console.log("템플릿 미리보기 선택·작업공간별 저장·기본 탐색·삭제·권한 차단을 1,280/390px 확인");
  } finally {await browser.close();}
}
verify().catch(error=>{console.error(error);process.exitCode=1;});
