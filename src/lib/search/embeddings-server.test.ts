import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { indexSearchBatch, lookupSemanticHits } from "./embeddings-server";

const settings = {
  apiKey:"non-secret-fixture", project:"project-fixture", workspace:"workspace-fixture",
  model:"embedding-fixture", dimensions:3,
};
const claimed = {generation:"generation-fixture", token:"lease-fixture", identifiers:["가상작성",null], format:"text",title:"",
  body:"가상작성 qa-employee@example.invalid 010-0000-0246 " + "수강 일정과 강의 안내. ".repeat(210)};

function rpcFixture(responses: Record<string,unknown[]>) {
  const calls: Array<{name:string; body:Record<string,unknown>}> = [];
  const db = createClient("https://fixture.invalid","not-a-real-key",{global:{
    fetch:async (input,init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      assert.equal(url.origin,"https://fixture.invalid");
      const name = url.pathname.replace("/rest/v1/rpc/","");
      calls.push({name,body:JSON.parse(String(init?.body))});
      const queue = responses[name];
      assert.ok(queue?.length,"Unexpected RPC " + name);
      const result = queue.shift();
      return result instanceof Response ? result : Response.json(result);
    },
  }});
  return {db,calls};
}

test("인덱싱 워커가 마스킹한 청크를 전송하고 결과 index 순으로 같은 generation에 저장한다",async t => {
  const html = {...claimed,format:"html",title:"안내 제목",body:"<p data-marker='hiddenattr'>사전표본 " + claimed.body + "</p><script>hiddenfixture</script>"};
  const second = {...claimed,generation:"second-generation",body:"직 원표본과 가상작성긴이름의 강의 안내"};
  const {db,calls} = rpcFixture({claim_search_source_v2:[[html],[second],[]], save_search_vectors:[true,true],
    search_embedding_mask_names:[["사전표본"],["사전표본","직원표본","가상작성긴이름"]]});
  const expected:number[][] = [];
  const http = t.mock.method(globalThis,"fetch",async (input:RequestInfo | URL,init?: RequestInit) => {
    assert.equal(String(input),"https://api.openai.com/v1/embeddings");
    assert.equal(init?.method,"POST");
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("authorization"),"Bearer " + settings.apiKey);
    assert.equal(headers.get("openai-project"),settings.project);
    assert.equal(headers.get("content-type"),"application/json");
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model,settings.model);
    assert.equal(body.dimensions,settings.dimensions);
    assert.equal(body.encoding_format,"float");
    assert.ok(body.input.length>0);
    const data = (body.input as string[]).map((text,index) => {
      assert.match(text,/강의 안내/);
      assert.doesNotMatch(text,/가상작성|긴이름|사전표본|직\s*원표본|qa-employee|example\.invalid|0246|hiddenattr|hiddenfixture|<p|script/);
      const embedding = [index+1,0,1];
      expected.push(embedding);
      return {index,embedding};
    });
    return Response.json({data:data.reverse()});
  });
  assert.deepEqual(await indexSearchBatch(db,settings,6),{saved:2,superseded:0,deferred:0});
  assert.equal(http.mock.callCount(),2);
  assert.ok(expected.length>2);
  assert.deepEqual(calls.filter(c=>c.name==="search_embedding_mask_names").map(c=>c.body),
    Array(2).fill({p_workspace:settings.workspace,p_text:null}));
  assert.deepEqual(calls.filter(c=>c.name==="claim_search_source_v2").map(c=>c.body),
    Array(3).fill({p_workspace:settings.workspace,p_model:settings.model,p_dimensions:3}));
  assert.deepEqual(calls.filter(c=>c.name==="save_search_vectors").map(c=>c.body),[
    {p_generation:claimed.generation,p_model:settings.model,p_dimensions:3,p_vectors:expected.slice(0,-1)},
    {p_generation:second.generation,p_model:settings.model,p_dimensions:3,p_vectors:expected.slice(-1)},
  ]);
});

test("공급자 실패와 손상된 응답에서 저장을 생략하고 그 작업만 재시도 예약한다",async t => {
  for (const {label,response} of [
    {label:"외부 서비스 503",response:new Response("",{status:503})},
    {label:"잘못된 응답 인덱스",response:Response.json({data:[{index:1,embedding:[1,0,0]}]})},
    {label:"벡터 차원 불일치",response:Response.json({data:[{index:0,embedding:[1,0]}]})},
  ]) {
    await t.test(label,async child => {
      child.mock.method(globalThis,"fetch",async () => response);
      const {db,calls} = rpcFixture({claim_search_source_v2:[[{...claimed,body:"단일 문서 본문"}]],defer_search_source:[null],search_embedding_mask_names:[[]]});
      assert.deepEqual(await indexSearchBatch(db,settings,8),{saved:0,superseded:0,deferred:1});
      assert.deepEqual(calls.filter(call=>call.name!=="search_embedding_mask_names").map(call=>call.name),["claim_search_source_v2","defer_search_source"]);
      assert.deepEqual(calls.at(-1)?.body,{p_token:claimed.token});
    });
  }
});

test("빈 문서와 식별정보뿐인 문서는 외부 전송 없이 빈 벡터 버전을 저장한다",async t => {
  const http = t.mock.method(globalThis,"fetch",async () => {throw new Error("Unexpected external request");});
  const {db,calls} = rpcFixture({claim_search_source_v2:[
    [{...claimed,body:""}],[{...claimed,body:"qa-empty@example.invalid",generation:"replaced"}],[],
  ],save_search_vectors:[true,false],search_embedding_mask_names:[[],[]]});
  assert.deepEqual(await indexSearchBatch(db,settings,4),{saved:1,superseded:1,deferred:0});
  assert.equal(http.mock.callCount(),0);
  assert.deepEqual(calls.filter(call=>call.name==="save_search_vectors").map(call=>call.body.p_vectors),[[],[]]);
});

test("워크스페이스와 기능 상태를 검사하고 색인이 준비된 경우에만 의미 조회를 실행한다",async t => {
  const fixtures = { SEARCH_SEMANTIC_ENABLED:"true", SEARCH_EMBEDDING_API_KEY:settings.apiKey,
    SEARCH_EMBEDDING_PROJECT:settings.project, SEARCH_EMBEDDING_WORKSPACE_ID:settings.workspace,
    SEARCH_EMBEDDING_MODEL:settings.model, SEARCH_EMBEDDING_DIMENSIONS:"3" };
  for (const [name,value] of Object.entries(fixtures)) {
    const previous = process.env[name];
    process.env[name]=value;
    t.after(() => { if (previous===undefined) delete process.env[name]; else process.env[name]=previous; });
  }
  const hit = {source_type:"course",source_id:"fixture",title:"검색 결과",snippet:"안내",url:"/services/course-operations/fixture",similarity:0.8};
  const name = "가상사전표본", mixed = name+" 강의 일정";
  const {db,calls} = rpcFixture({search_vectors_ready:[false,true,true,true,true],search_embedding_mask_names:[
    [],[name],[name],new Response("",{status:503}),
  ],match_search:[[hit],[hit]]});
  const scope = {p_user:"fixture-user",p_workspace:settings.workspace,p_model:settings.model,p_dimensions:3,p_types:["course"]};
  const http = t.mock.method(globalThis,"fetch",async (_input:RequestInfo | URL,init?:RequestInit) => {
    const body = JSON.parse(String(init?.body));
    assert.equal(body.input.length,1);
    assert.doesNotMatch(body.input[0],/가상사전표본/);
    assert.match(body.input[0],/합성 검색|강의 일정/);
    return Response.json({data:[{index:0,embedding:[1,0,0]}]});
  });
  assert.deepEqual(await lookupSemanticHits(db,"fixture-user","other-workspace",undefined,10,"합성 검색"),[]);
  process.env.SEARCH_SEMANTIC_ENABLED="false";
  assert.deepEqual(await lookupSemanticHits(db,"fixture-user",settings.workspace,undefined,10,"합성 검색"),[]);
  assert.equal(http.mock.callCount(),0);
  assert.equal(calls.length,0);
  process.env.SEARCH_SEMANTIC_ENABLED="true";
  assert.deepEqual(await lookupSemanticHits(db,"fixture-user",settings.workspace,["course"],10,"합성 검색"),[]);
  assert.equal(http.mock.callCount(),0);
  assert.deepEqual([...calls],[{name:"search_vectors_ready",body:scope}]);
  assert.deepEqual(await lookupSemanticHits(db,"fixture-user",settings.workspace,["course"],10,"합성 검색"),[hit]);
  assert.equal(http.mock.callCount(),1);
  assert.deepEqual([...calls],[
    {name:"search_vectors_ready",body:scope},{name:"search_vectors_ready",body:scope},
    {name:"search_embedding_mask_names",body:{p_workspace:settings.workspace,p_text:"합성 검색"}},
    {name:"match_search",body:{...scope,p_vector:"[1,0,0]",p_limit:10,p_min_similarity:0.45}},
  ]);
  assert.deepEqual(await lookupSemanticHits(db,"fixture-user",settings.workspace,["course"],10,name),[]);
  assert.equal(http.mock.callCount(),1);
  assert.deepEqual(await lookupSemanticHits(db,"fixture-user",settings.workspace,["course"],10,mixed),[hit]);
  assert.equal(http.mock.callCount(),2);
  await assert.rejects(lookupSemanticHits(db,"fixture-user",settings.workspace,["course"],10,mixed));
  assert.equal(http.mock.callCount(),2);
  assert.deepEqual(calls.filter(call=>call.name==="search_embedding_mask_names").map(call=>call.body.p_text),["합성 검색",name,mixed,mixed]);
});

test("배치 도중 이름 사전 조회가 실패하면 다음 원본의 전송을 보류한다",async () => {
  const next = {...claimed,generation:"next-generation",token:"next-lease",body:"새등록표본 수업 일정"};
  const {db,calls} = rpcFixture({claim_search_source_v2:[[claimed],[next]],save_search_vectors:[true],
    search_embedding_mask_names:[[],new Response("",{status:503})],defer_search_source:[null]});
  const sent:string[] = [];
  const result = await indexSearchBatch(db,settings,5,async (_settings,inputs)=>{
    sent.push(...inputs);
    return inputs.map(()=>[1,0,0]);
  });
  assert.deepEqual(result,{saved:1,superseded:0,deferred:1});
  assert.ok(sent.length>0);
  assert.ok(sent.every(text=>!text.includes("새등록표본")));
  assert.deepEqual(calls.at(-1),{name:"defer_search_source",body:{p_token:next.token}});
});

test("워커가 이름 사전을 읽지 못하면 문서 내용을 외부로 보내지 않는다",async t=>{
  const http = t.mock.method(globalThis,"fetch",async()=>{throw new Error("Unexpected provider request");});
  const {db,calls} = rpcFixture({claim_search_source_v2:[[claimed]],search_embedding_mask_names:[new Response("",{status:503})],
    defer_search_source:[null]});
  assert.deepEqual(await indexSearchBatch(db,settings,2),{saved:0,superseded:0,deferred:1});
  assert.equal(http.mock.callCount(),0);
  assert.ok(calls.some(c=>c.name==="search_embedding_mask_names"));
  assert.ok(calls.every(c=>c.name!=="save_search_vectors"));
  assert.deepEqual(calls.at(-1),{name:"defer_search_source",body:{p_token:claimed.token}});
});
