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
      return Response.json(queue.shift());
    },
  }});
  return {db,calls};
}

test("인덱싱 워커가 마스킹한 청크를 전송하고 결과 index 순으로 같은 generation에 저장한다",async t => {
  const html = {...claimed,format:"html",title:"안내 제목",body:"<p data-marker='hiddenattr'>" + claimed.body + "</p><script>hiddenfixture</script>"};
  const {db,calls} = rpcFixture({claim_search_source_v2:[[html],[]], save_search_vectors:[true]});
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
    assert.ok(body.input.length>1);
    const data = (body.input as string[]).map((text,index) => {
      assert.match(text,/강의 안내/);
      assert.doesNotMatch(text,/가상작성|qa-employee|example\.invalid|0246|hiddenattr|hiddenfixture|<p|script/);
      const embedding = [index+1,0,1];
      expected.push(embedding);
      return {index,embedding};
    });
    return Response.json({data:data.reverse()});
  });
  assert.deepEqual(await indexSearchBatch(db,settings,6),{saved:1,superseded:0,deferred:0});
  assert.equal(http.mock.callCount(),1);
  assert.deepEqual(calls.map(call=>call.name),["claim_search_source_v2","save_search_vectors","claim_search_source_v2"]);
  assert.deepEqual(calls[0].body,{p_workspace:settings.workspace,p_model:settings.model,p_dimensions:3});
  assert.deepEqual(calls[1].body,{p_generation:claimed.generation,p_model:settings.model,p_dimensions:3,p_vectors:expected});
});

test("공급자 실패와 손상된 응답에서 저장을 생략하고 그 작업만 재시도 예약한다",async t => {
  for (const {label,response} of [
    {label:"외부 서비스 503",response:new Response("",{status:503})},
    {label:"잘못된 응답 인덱스",response:Response.json({data:[{index:1,embedding:[1,0,0]}]})},
    {label:"벡터 차원 불일치",response:Response.json({data:[{index:0,embedding:[1,0]}]})},
  ]) {
    await t.test(label,async child => {
      child.mock.method(globalThis,"fetch",async () => response);
      const {db,calls} = rpcFixture({claim_search_source_v2:[[{...claimed,body:"단일 문서 본문"}]],defer_search_source:[null]});
      assert.deepEqual(await indexSearchBatch(db,settings,8),{saved:0,superseded:0,deferred:1});
      assert.deepEqual(calls.map(call=>call.name),["claim_search_source_v2","defer_search_source"]);
      assert.deepEqual(calls[1].body,{p_token:claimed.token});
    });
  }
});

test("빈 문서와 식별정보뿐인 문서는 외부 전송 없이 빈 벡터 버전을 저장한다",async t => {
  const http = t.mock.method(globalThis,"fetch",async () => {throw new Error("Unexpected external request");});
  const {db,calls} = rpcFixture({claim_search_source_v2:[
    [{...claimed,body:""}],[{...claimed,body:"qa-empty@example.invalid",generation:"replaced"}],[],
  ],save_search_vectors:[true,false]});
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
  const {db,calls} = rpcFixture({search_vectors_ready:[false,true],match_search:[[hit]]});
  const scope = {p_user:"fixture-user",p_workspace:settings.workspace,p_model:settings.model,p_dimensions:3,p_types:["course"]};
  const http = t.mock.method(globalThis,"fetch",async (_input:RequestInfo | URL,init?:RequestInit) => {
    assert.deepEqual(JSON.parse(String(init?.body)).input,["합성 검색"]);
    return Response.json({data:[{index:0,embedding:[1,0,0]}]});
  });
  assert.deepEqual(await lookupSemanticHits(db,"fixture-user","other-workspace",undefined,10,"합성 검색"),[]);
  process.env.SEARCH_SEMANTIC_ENABLED="false";
  assert.deepEqual(await lookupSemanticHits(db,"fixture-user",settings.workspace,undefined,10,"합성 검색"),[]);
  assert.equal(http.mock.callCount(),0);
  assert.deepEqual(calls,[]);
  process.env.SEARCH_SEMANTIC_ENABLED="true";
  assert.deepEqual(await lookupSemanticHits(db,"fixture-user",settings.workspace,["course"],10,"합성 검색"),[]);
  assert.equal(http.mock.callCount(),0);
  assert.deepEqual(calls,[{name:"search_vectors_ready",body:scope}]);
  assert.deepEqual(await lookupSemanticHits(db,"fixture-user",settings.workspace,["course"],10,"합성 검색"),[hit]);
  assert.equal(http.mock.callCount(),1);
  assert.deepEqual(calls,[
    {name:"search_vectors_ready",body:scope},{name:"search_vectors_ready",body:scope},
    {name:"match_search",body:{...scope,p_vector:"[1,0,0]",p_limit:10,p_min_similarity:0.45}},
  ]);
});
