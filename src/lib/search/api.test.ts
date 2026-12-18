import assert from "node:assert/strict";
import Module, { createRequire } from "node:module";
import test from "node:test";
import "next/dist/server/node-environment-baseline";
import { createClient } from "@supabase/supabase-js";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config } from "../../proxy";
import { COURSE_STATUSES } from "../course-operations/course-status";
import type { SearchHit } from "./model";

function signal() {
  let notify!: () => void;
  const ready = new Promise<void>(resolve => { notify = resolve; });
  return {ready,notify};
}

test("검색 API 경로만 세션 프록시를 건너뛰고 인접 경로와 일반 페이지에는 적용한다", () => {
  const matches = (url: string) => unstable_doesMiddlewareMatch({config, nextConfig: {}, url});
  for (const url of ["/api/search", "/api/search/", "/api/search?test=true"]) {
    assert.equal(matches(url), false, url);
  }
  for (const url of ["/api/search-other", "/api/search/detail", "/api/searches", "/api/notes", "/", "/services/course-operations"]) {
    assert.equal(matches(url), true, url);
  }
});

test("검색 POST는 인증·소속·입력·호출 제한을 검사하고 결과를 캐시하지 않는다", async (t) => {
  const userId = "11111111-1111-4111-8111-111111111111";
  const workspaceId = "22222222-2222-4222-8222-222222222222";
  let loggedIn = false;
  let member = false;
  let allowed = true;
  let configured: string | null = workspaceId;
  const contextCourse = {id:"33333333-3333-4333-8333-333333333333", name:"질문 검증 강의", instructor_name:"합성강사", cohort:"2기",
    free_webinar_at:null, channels:[{channel_name:"합성채널",request_status:"confirmed"}]};
  const paths: string[] = [];
  let sourceCalls = 0, eventCalls = 0, instructorCalls = 0;
  let storageReads = 0, storageFailed = false;
  const semanticScopes:string[][]=[];
  const contactQuery = "합성 주소록 이름 질의";
  const contactId = "93000000-0000-4000-8000-000000000005";
  const contactHit = {source_type:"contact",source_id:"contact:"+contactId,title:"합성 이름 qa-contact@example.invalid",snippet:"합성 주소록 010-0000-9876",
    url:"/services/address-books/"+contextCourse.id+"?contact="+contactId,score:85};
  const curriculumHit = {source_type:"course_info",source_id:"info:"+contextCourse.id,title:"수업 구성",snippet:"수강 혜택",
    url:"/services/course-operations/"+contextCourse.id+"/information",similarity:0.9};
  const agendaQuery = "이번주 팀 일정";
  let agendaRevision = "", agendaFailed = false;
  let onCalendar: (()=>Promise<void>) | undefined;
  let onStorage: (()=>Promise<void>) | undefined;
  let onAuthorization: (()=>Promise<void>) | undefined;
  const commonQuery = "합성공통자료실";
  let catalogRevision="", projectedLinks:Array<{title:string;anchor:string}>|undefined;
  let rejectCatalogWrite=false;
  const writes:Array<{p_revision:string;p_entries:Array<{title:string;anchor:string}>}>=[];
  const ledgerCalls:Array<{p_workspace:string;p_query:string;p_limit:number}>=[];
  const supplyCalls:Array<{p_user:string;p_workspace:string;p_super_admin:boolean;p_query:string;p_limit:number}>=[];
  const supplyQuery="합성 촬영비품";
  const supplyId="11112500-0000-4000-8000-000000000001";
  const supplyHit={source_type:"supply",source_id:"supply:"+supplyId,title:supplyQuery,snippet:"승인 대기",score:85,url:"/hr/supplies/"+supplyId};
  const companion={source_type:"course",source_id:contextCourse.id,title:"관련 강의",snippet:"",score:75,url:"/services/course-operations/"+contextCourse.id};
  let supplyFailed=false;
  const workdayCalls:Array<{p_user:string;p_workspace:string;p_super_admin_email:string;p_query:string;p_limit:number}>=[];
  const workdayQuery="합성 팀업무 진행";
  const workId="71110000-0000-4000-8000-000000000001";
  const taskHit={source_type:"workday",source_id:"task:"+workId,title:workdayQuery,snippet:"업무",score:85,url:"/hr?task="+workId+"#work-task-"+workId};
  let workdayFailed=false;
  const templateQuery="합성 템플릿 문구";
  const templateKey="4".repeat(64);
  const templateHit={source_type:"template",source_id:"template:"+templateKey,title:templateQuery,snippet:"알림톡",score:85,
    url:"/services/message-automation/templates?template="+templateKey+"&workspace="+workspaceId+"#selected-template-preview"};
  const ledgerQuery="합성입금거래";
  const ledgerId="11112400-0000-4000-8000-000000000001";
  const ledgerHit={source_type:"ledger",source_id:"ledger:"+ledgerId,title:ledgerQuery,snippet:"12월 입금",score:85,url:"/services/cash-ledger?entry="+ledgerId};
  let ledgerFailed=false;
  const session = createClient("https://session-fixture.invalid","fixture-session",{global:{fetch:async(input,init)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    assert.equal(url.pathname,"/rest/v1/rpc/search_cash_ledger_entries");
    const args=JSON.parse(String(init?.body));
    ledgerCalls.push(args);
    assert.equal(args.p_workspace,workspaceId);
    return ledgerFailed ? Response.json({message:"synthetic lookup failed"},{status:500})
      : Response.json(args.p_query===ledgerQuery?[ledgerHit]:[]);
  }}});
  const fallbackHit:SearchHit = {source_type:"link",source_id:"fixture-fallback",title:commonQuery+" 강의 링크",snippet:"",
    url:"/services/course-operations/"+contextCourse.id,score:60};
  const calls: Array<{p_user: string; p_workspace: string | null; p_query: string; p_types: string[] | null;
    p_limit: number; p_links: Array<{col: string; label: string; subject: string; cohort?: string | null}>;
    p_subject?:string; p_cohort?:string|null; p_statuses?:string[]; p_include_channels?:boolean; p_include_instructors?:boolean}> = [];
  const admin = createClient("https://fixture.invalid", "fixture-key", { global: {
    fetch: async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      const operation = url.pathname.replace("/rest/v1/rpc/","");
      const payload = JSON.parse(String(init?.body));
      if (operation==="search_workday_records") {
        workdayCalls.push(payload);
        return workdayFailed ? Response.json({message:"synthetic workday failure"},{status:500})
          : Response.json(payload.p_query===workdayQuery?[taskHit]:[]);
      }
      if (operation==="search_supply_requests") {
        supplyCalls.push(payload);
        return supplyFailed ? Response.json({message:"synthetic supply failure"},{status:500})
          : Response.json(payload.p_query===supplyQuery?[supplyHit]:[]);
      }
      if (operation==="save_search_common_link_catalog") {
        writes.push(payload);
        return rejectCatalogWrite ? Response.json({message:"fixture catalog unavailable"},{status:500}) : Response.json(true);
      }
      assert.ok(["run_dashboard_search","run_dashboard_search_with_context"].includes(operation));
      paths.push(operation);
      assert.equal(url.search, "");
      assert.equal(payload.p_user, userId);
      assert.equal(payload.p_workspace, configured);
      calls.push(payload);
      await onAuthorization?.();
      return Response.json(!member ? {status:403} : !allowed ? {status:429} :
        {status:200, workspace_id:workspaceId, role:"operator", results:[],
          ...(payload.p_query===contactQuery && {results:[contactHit]}),
          ...(payload.p_query===supplyQuery && (!payload.p_types || payload.p_types.includes("course")) && {results:[companion]}),
          ...(payload.p_query===workdayQuery && (!payload.p_types || payload.p_types.includes("course")) && {results:[companion]}),
          ...(payload.p_query===templateQuery && (!payload.p_types || payload.p_types.includes("template")) && {template_hits:[templateHit]}),
          ...(payload.p_query===templateQuery && (!payload.p_types || payload.p_types.includes("course")) && {results:[companion]}),
          ...(payload.p_query===commonQuery && (!payload.p_types || payload.p_types.includes("link")) &&
            {common_link_revision:catalogRevision || (storageFailed?"api-broken":"api-loaded"),results:[fallbackHit],
              ...(projectedLinks!==undefined && {common_link_entries:projectedLinks})}),
          ...(agendaRevision && payload.p_query===agendaQuery && {common_link_revision:agendaRevision,results:[fallbackHit]}),
          ...(operation==="run_dashboard_search_with_context" && {matched_courses:[contextCourse],matched_instructors:["뒤쪽후보강사"]})});
    },
  } });
  const load = createRequire(import.meta.url);
  const afterResponse:Array<()=>Promise<void>>=[];
  // Replace only request-scoped environment boundaries in this isolated test process.
  const dependencies = {
    "next/server":{after:(work:()=>Promise<void>)=>afterResponse.push(work)},
    "../supabase/server": { createClient: async () => session },
    "../supabase/admin": { createAdminClient: () => admin },
    "../supabase/auth": { getAuthenticatedUser: () => loggedIn ? { id: userId } : null },
    "../course-operations/server": { configuredCourseOperationsWorkspaceId: () => configured },
    "./embeddings-server": {lookupSemanticHits:async (_admin:unknown,_user:string,_ws:string,types:string[])=>{
      semanticScopes.push(types);
      if (types.length===1 && types[0]==="student") return [{
        source_type:"student",source_id:"enrollment:fixture",title:"수강생 표본",snippet:"부분환불자",
        url:"/services/course-roster/fixture#enrollment-fixture",similarity:0.9,
      }];
      return [curriculumHit];
    }},
    "../admin/common-links-storage": {loadCommonLinks:async()=>{
      storageReads++;
      await onStorage?.();
      if (storageFailed) throw new Error("storage unavailable");
      return [{label:agendaRevision ? agendaQuery : commonQuery,url:"https://example.invalid/private-api-destination"}];
    }},
    "../shared-calendar/server": {loadCalendarEvents:async ()=>{
      eventCalls++;
      await onCalendar?.();
      if (agendaFailed) throw new Error("calendar unavailable");
      return [];
    }},
    "../shared-calendar/sources-server": {loadCalendarSources:async ()=>{sourceCalls++; return {sources:[]};}},
    "../instructors/server": {instructorIndex:async ()=>{instructorCalls++; return [
      {id:"matched",name:"일치강사",courseName:"뒤쪽후보강사",count:16},
      {id:"other",name:"다른강사",courseName:"다른강의",count:1},
    ];}},
  };
  for (const [specifier, exports] of Object.entries(dependencies)) {
    const id = load.resolve(specifier);
    const original = load.cache[id];
    const mock = new Module(id);
    mock.exports = exports;
    mock.loaded = true;
    load.cache[id] = mock;
    t.after(() => { if (original) load.cache[id] = original; else delete load.cache[id]; });
  }
  const { POST } = await import("../../app/api/search/route");
  const send = (body: unknown) => POST(new Request("https://fixture.invalid/api/search", {
    method: "POST", headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  }));
  assert.equal((await send({ q: "검증" })).status, 401);
  assert.equal(calls.length, 0);
  loggedIn = true;
  assert.equal((await send({ q: "검증" })).status, 403);
  assert.equal(ledgerCalls.length,0);
  assert.equal(supplyCalls.length,0);
  assert.equal(workdayCalls.length,0);
  assert.equal(calls.length, 1);
  member = true;
  for (const invalid of ["{", { q: "가".repeat(151) }, { q: "검증", types: ["unknown"] }, { q: "검증", limit: -1 }, { q: "검증", workspace_id: "other" }]) {
    assert.equal((await send(invalid)).status, 400);
  }
  assert.equal(calls.length,1);
  assert.deepEqual(await (await send({ q: "  " })).json(), { results: [] });
  assert.equal(calls.length,2);
  assert.equal(calls.at(-1)?.p_query,"");
  allowed = false;
  assert.equal((await send({ q: "검증" })).status, 429);
  assert.equal(ledgerCalls.length,0);
  assert.equal(supplyCalls.length,0);
  assert.equal(workdayCalls.length,0);
  assert.equal(calls.length,3);
  allowed = true;
  configured = null;
  const result = await send({ q: "검증", types: ["course"], limit: 1 });
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("cache-control"), "private, no-store");
  assert.equal(result.headers.get("vary"), "Cookie");
  assert.deepEqual(await result.json(), { results: [] });
  assert.equal(calls.length,4);
  assert.deepEqual(calls.at(-1), {p_user:userId, p_workspace:null, p_query:"검증", p_types:["course"], p_limit:1, p_links:[]});
  const chat = await send({q:"조은정 무료단톡방"});
  assert.equal(chat.status,200);
  assert.equal(calls.length,5);
  assert.deepEqual(calls.at(-1)?.p_links.map(link => link.col).sort(), ["free_kakao_room_1_link","free_kakao_room_2_link"]);
  assert.ok(calls.at(-1)?.p_links.every(link => link.subject === "조은정" && link.label));
  const privateQuery = "qa-private@example.invalid";
  const privateResult = await send({q:privateQuery});
  assert.equal(privateResult.status,200);
  const timing = privateResult.headers.get("server-timing") ?? "";
  assert.match(timing,/^auth;dur=\d+(?:\.\d+)?,\s*search;dur=\d+(?:\.\d+)?,\s*context;dur=\d+(?:\.\d+)?$/);
  for (const value of [userId,workspaceId,privateQuery]) assert.equal(timing.includes(value),false);
  assert.ok(paths.every(p=>p==="run_dashboard_search"));
  async function question(q:string,types:string[],rpc:string) {
    const before = calls.length;
    const response = await send({q,types});
    assert.equal(response.status,200);
    assert.equal(calls.length,before+1,q);
    assert.equal(paths.at(-1),rpc,q);
    return (await response.json()).results as SearchHit[];
  }
  const contextRpc = "run_dashboard_search_with_context", baseRpc = "run_dashboard_search";
  const channelHits = await question("합성강사 2기 유튜브 출연 채널",["course_info"],contextRpc);
  assert.equal(calls.at(-1)?.p_subject,"합성");
  assert.equal(calls.at(-1)?.p_cohort,"2기");
  assert.deepEqual(calls.at(-1)?.p_statuses,COURSE_STATUSES);
  assert.equal(calls.at(-1)?.p_include_channels,true);
  assert.equal(calls.at(-1)?.p_include_instructors,false);
  assert.ok(channelHits.some(hit=>hit.url==="/services/youtube-management/"+contextCourse.id && hit.snippet.includes("합성채널 · 출연 확정")));
  const teacherHits = await question("합성강사 2기 강사 프로필",["teacher"],contextRpc);
  assert.equal(calls.at(-1)?.p_include_instructors,true);
  assert.equal(calls.at(-1)?.p_include_channels,false);
  assert.equal(instructorCalls,1);
  assert.deepEqual(teacherHits.map(hit=>hit.url),["/services/instructors/matched"]);
  await question("합성강사 종료 보고서",["course_info"],contextRpc);
  assert.equal(calls.at(-1)?.p_cohort,null);
  assert.equal(calls.at(-1)?.p_include_instructors,false);
  assert.equal(calls.at(-1)?.p_include_channels,false);
  await question("합성강사 2기 유튜브 출연 채널",["document"],baseRpc);
  await question("합성강사 2기 강사 프로필",["student"],baseRpc);
  const agenda = await question("이번주 팀 일정",["schedule"],baseRpc);
  assert.equal(agenda[0]?.source_type,"schedule");
  assert.equal(eventCalls,1);
  assert.equal(sourceCalls,1);
  await question("이번주 팀 일정",["course_info"],baseRpc);
  assert.equal(eventCalls,1);
  assert.equal(sourceCalls,1);
  assert.equal(storageReads,0);
  await question(commonQuery,["document"],baseRpc);
  assert.equal(storageReads,0);
  const loaded = await send({q:commonQuery,types:["link"]});
  assert.equal(loaded.status,200);
  const loadedBody = await loaded.json();
  assert.ok((loadedBody.results as SearchHit[]).some(hit=>hit.url.startsWith("/services/tools/links#common-link-")));
  assert.doesNotMatch(JSON.stringify(loadedBody),/private-api-destination|example\.invalid/);
  assert.equal(storageReads,1);
  storageFailed = true;
  const partial = await send({q:commonQuery,types:["link"]});
  assert.equal(partial.status,200);
  const partialBody = await partial.json();
  assert.equal(partialBody.commonLinksUnavailable,true);
  assert.deepEqual((partialBody.results as SearchHit[]).map(h=>h.source_id),[fallbackHit.source_id]);
  assert.equal(storageReads,2);
  member = false;
  assert.equal((await send({q:"합성강사 강사 프로필"})).status,403);
  assert.equal((await send({q:commonQuery,types:["link"]})).status,403);
  member = true;
  allowed = false;
  assert.equal((await send({q:"합성강사 강사 프로필"})).status,429);
  assert.equal((await send({q:commonQuery,types:["link"]})).status,429);
  assert.equal(storageReads,2);
  assert.equal(instructorCalls,1);
  allowed = true;
  storageFailed = false;
  agendaRevision = "parallel-agenda";
  const rpcEntered = signal(), rpcAllowed = signal(), agendaEntered = signal(), storageEntered = signal();
  const agendaReleased = signal(), storageReleased = signal();
  onAuthorization = async()=>{rpcEntered.notify(); await rpcAllowed.ready;};
  onCalendar = async()=>{agendaEntered.notify(); await agendaReleased.ready;};
  onStorage = async()=>{storageEntered.notify(); await storageReleased.ready;};
  const previousCalendar = eventCalls, previousReads = storageReads;
  const pending = send({q:agendaQuery,types:["schedule","link"]});
  await rpcEntered.ready;
  assert.equal(eventCalls,previousCalendar);
  assert.equal(storageReads,previousReads);
  rpcAllowed.notify();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.all([agendaEntered.ready,storageEntered.ready]),
      new Promise<never>((_,reject)=>{timeout=setTimeout(()=>reject(new Error("조회 중 하나가 상대 응답을 기다립니다.")),3000);}),
    ]);
  } finally {
    clearTimeout(timeout);
    agendaReleased.notify();
    storageReleased.notify();
  }
  const merged = await pending;
  assert.equal(merged.status,200);
  const {results:mergedHits} = await merged.json() as {results:SearchHit[]};
  assert.equal(mergedHits.length,3);
  assert.ok(mergedHits.some(hit=>hit.source_id===fallbackHit.source_id));
  assert.ok(mergedHits.some(hit=>hit.source_type==="schedule" && hit.url.startsWith("/calendar?date=")));
  assert.ok(mergedHits.some(hit=>hit.url.startsWith("/services/tools/links#common-link-")));
  onCalendar = onStorage = onAuthorization = undefined;
  agendaRevision = "parallel-storage-failure";
  storageFailed = true;
  const storageFailure = await send({q:agendaQuery,types:["schedule","link"]});
  assert.equal(storageFailure.status,200);
  const partialAgenda = await storageFailure.json();
  assert.equal(partialAgenda.commonLinksUnavailable,true);
  assert.deepEqual((partialAgenda.results as SearchHit[]).map(hit=>hit.source_type).sort(),["link","schedule"]);
  storageFailed = false;
  agendaRevision="";
  for (const work of afterResponse.splice(0)) await work();
  const anchor="common-link-"+"a".repeat(64);
  const coldReads=storageReads;
  catalogRevision="catalog-hit-never-loaded";
  projectedLinks=[{title:commonQuery,anchor}];
  const cached=await send({q:commonQuery,types:["link"]});
  assert.equal(cached.status,200);
  const cachedBody=await cached.json();
  assert.deepEqual((cachedBody.results as SearchHit[]).map(h=>h.url),["/services/tools/links#"+anchor,fallbackHit.url]);
  assert.equal(storageReads,coldReads);
  assert.equal(afterResponse.length,0);
  catalogRevision="catalog-known-empty";
  projectedLinks=[];
  assert.deepEqual((await (await send({q:commonQuery,types:["link"]})).json()).results,[fallbackHit]);
  assert.equal(storageReads,coldReads);
  catalogRevision="catalog-save-failed";
  projectedLinks=undefined;
  rejectCatalogWrite=true;
  const uncached=await send({q:commonQuery,types:["link"]});
  assert.equal(uncached.status,200);
  const uncachedBody=await uncached.json();
  assert.ok(!uncachedBody.commonLinksUnavailable);
  assert.ok((uncachedBody.results as SearchHit[]).some(h=>h.url.startsWith("/services/tools/links#common-link-")));
  assert.ok((uncachedBody.results as SearchHit[]).some(h=>h.source_id===fallbackHit.source_id));
  assert.equal(storageReads,coldReads+1);
  assert.equal(writes.some(c=>c.p_revision===catalogRevision),false);
  assert.equal(afterResponse.length,1);
  for (const work of afterResponse.splice(0)) await work();
  const attempted=writes.find(c=>c.p_revision===catalogRevision);
  assert.ok(attempted);
  assert.ok(attempted.p_entries.length>0);
  for (const row of attempted.p_entries) assert.deepEqual(Object.keys(row).sort(),["anchor","title"]);
  assert.doesNotMatch(JSON.stringify([cachedBody,uncachedBody,attempted]),/example\.invalid|private-api-destination|https?:\/\//);
  rejectCatalogWrite=false;
  agendaFailed=true;
  agendaRevision="parallel-calendar-failure";
  assert.equal((await send({q:agendaQuery,types:["schedule","link"]})).status,500);
  const previousSemantic = process.env.SEARCH_SEMANTIC_ENABLED;
  try {
    process.env.SEARCH_SEMANTIC_ENABLED="true";
    const semanticBeforeTemplates=semanticScopes.length;
    for (const types of [undefined,["template"],["course","template"]]) {
      const result=await send({q:templateQuery,types});
      assert.equal(result.status,200);
      const hits=(await result.json()).results as SearchHit[];
      assert.deepEqual(hits.map(h=>h.url).sort(),(types?.length===1?[templateHit.url]:[templateHit.url,companion.url]).sort());
    }
    assert.equal(semanticScopes.length,semanticBeforeTemplates);
    const workdayBefore=workdayCalls.length, workdaySemanticBefore=semanticScopes.length;
    const work=await send({q:workdayQuery,types:["workday"]});
    assert.equal(work.status,200);
    assert.deepEqual(((await work.json()).results as SearchHit[]).map(hit=>hit.url),[taskHit.url]);
    assert.equal(workdayCalls.at(-1)?.p_user,userId);
    assert.equal(workdayCalls.at(-1)?.p_workspace,workspaceId);
    assert.equal(workdayCalls.at(-1)?.p_query,workdayQuery);
    workdayFailed=true;
    const missingWork=await send({q:workdayQuery,types:["workday","course"]});
    assert.equal(missingWork.status,200);
    const missingWorkBody=await missingWork.json();
    assert.equal(missingWorkBody.workdayUnavailable,true);
    assert.deepEqual((missingWorkBody.results as SearchHit[]).map(hit=>hit.source_id),[companion.source_id]);
    assert.equal(semanticScopes.length,workdaySemanticBefore);
    workdayFailed=false;
    await send({q:workdayQuery,types:["ad"]});
    assert.equal(workdayCalls.length,workdayBefore+2);
    const supplyBefore=supplyCalls.length,supplySemanticBefore=semanticScopes.length;
    const supplies=await send({q:supplyQuery,limit:6});
    assert.equal(supplies.status,200);
    assert.deepEqual(((await supplies.json()).results as SearchHit[]).map(h=>h.source_id).sort(),[companion.source_id,supplyHit.source_id].sort());
    assert.deepEqual(supplyCalls.at(-1),{p_user:userId,p_workspace:workspaceId,p_super_admin:false,p_query:supplyQuery,p_limit:6});
    const onlySupplies=await send({q:supplyQuery,types:["supply"]});
    assert.deepEqual(((await onlySupplies.json()).results as SearchHit[]).map(h=>h.url),[supplyHit.url]);
    supplyFailed=true;
    const failedSupply=await send({q:supplyQuery,types:["course","supply"]});
    assert.equal(failedSupply.status,200);
    const failedSupplyBody=await failedSupply.json();
    assert.equal(failedSupplyBody.supplyUnavailable,true);
    assert.deepEqual((failedSupplyBody.results as SearchHit[]).map(h=>h.source_id),[companion.source_id]);
    assert.equal(semanticScopes.length,supplySemanticBefore);
    supplyFailed=false;
    await send({q:supplyQuery,types:["ad"]});
    assert.equal(supplyCalls.length,supplyBefore+3);
    const ledgerBefore=ledgerCalls.length, semanticBefore=semanticScopes.length;
    const allLedger=await send({q:ledgerQuery,limit:5});
    assert.equal(allLedger.status,200);
    assert.ok(((await allLedger.json()).results as SearchHit[]).some(row=>row.source_id===ledgerHit.source_id));
    assert.deepEqual(ledgerCalls.at(-1),{p_workspace:workspaceId,p_query:ledgerQuery,p_limit:5});
    assert.equal(semanticScopes.length,semanticBefore);
    const ledgerOnly=await send({q:ledgerQuery,types:["ledger"]});
    assert.deepEqual(((await ledgerOnly.json()).results as SearchHit[]).map(row=>row.url),[ledgerHit.url]);
    assert.equal(ledgerCalls.length,ledgerBefore+2);
    await send({q:ledgerQuery,types:["schedule"]});
    assert.equal(ledgerCalls.length,ledgerBefore+2);
    ledgerFailed=true;
    const ledgerFailure=await send({q:ledgerQuery,types:["ledger"]});
    assert.equal(ledgerFailure.status,200);
    const failureBody=await ledgerFailure.json();
    assert.equal(failureBody.ledgerUnavailable,true);
    assert.deepEqual(failureBody.results,[]);
    ledgerFailed=false;
    const courseInfo = await send({q:"수업에서 어떤 내용을 학습하나요",types:["course_info"]});
    assert.equal(courseInfo.status,200);
    const {results} = await courseInfo.json() as {results:SearchHit[]};
    assert.deepEqual(semanticScopes.at(-1),["course_info"]);
    assert.deepEqual(results.map(h=>[h.source_type,h.source_id,h.url]),[["course_info",curriculumHit.source_id,curriculumHit.url]]);
    const attendees=await send({q:"수업료의 일부를 돌려받은 분들",types:["student"]});
    assert.equal(attendees.status,200);
    assert.deepEqual(semanticScopes.at(-1),["student"]);
    assert.ok((await attendees.json()).results.some((h:SearchHit)=>h.source_id==="enrollment:fixture" && h.source_type==="student"));
    const lookupCount=semanticScopes.length;
    const adResponse=await send({q:"구글 일별 광고 지표",types:["ad"]});
    assert.equal(adResponse.status,200);
    assert.deepEqual(calls.at(-1)?.p_types,["ad"]);
    assert.equal(semanticScopes.length,lookupCount);
    for (const types of [undefined,["contact"],["course","document","course_info","schedule","student","teacher","link","contact"]]) {
      const response=await send({q:contactQuery,types});
      assert.equal(response.status,200);
      const reply=await response.json() as {results:SearchHit[]};
      assert.deepEqual(reply.results.map(h=>[h.source_type,h.url]),[["contact",contactHit.url]]);
      assert.doesNotMatch(JSON.stringify(reply),/qa-contact|example\.invalid|9876/);
      assert.equal(semanticScopes.length,lookupCount);
    }
  } finally {
    if (previousSemantic===undefined) delete process.env.SEARCH_SEMANTIC_ENABLED;
    else process.env.SEARCH_SEMANTIC_ENABLED=previousSemantic;
  }
});
