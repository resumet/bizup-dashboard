import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "../../app/api/internal/search-index/route";

test("예약 색인은 인증 후 HTML 본문을 복구하고 의미 검색 사용 시에만 벡터를 처리한다",async t => {
  const request = (authorization?: string) => new Request("https://fixture.invalid/api/internal/search-index", {
    headers: authorization === undefined ? {} : { authorization },
  });
  const calls: string[] = [];
  t.mock.method(globalThis,"fetch",async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    calls.push(url.pathname);
    assert.equal(url.host,"db.example.invalid");
    if (url.pathname.endsWith("/workspace_guide_pages")) {
      assert.equal(url.searchParams.get("html_visible_text"),"is.null");
      return Response.json([{ id:"synthetic",version:1,html_source:"<b>표시</b><script>숨김</script>" }]);
    }
    assert.equal(url.pathname,"/rest/v1/rpc/repair_guide_search_body");
    const body = JSON.parse(String(init?.body));
    assert.equal(body.p_visible_text,"표시");
    assert.ok(!JSON.stringify(body).includes("숨김"));
    return Response.json(true);
  });
  const fixtureSecret = "synthetic-cron-token";
  const required = ["SEARCH_EMBEDDING_API_KEY","SEARCH_EMBEDDING_PROJECT","SEARCH_EMBEDDING_WORKSPACE_ID"];
  for (const key of ["SEARCH_SEMANTIC_ENABLED","CRON_SECRET","NEXT_PUBLIC_SUPABASE_URL","SUPABASE_SERVICE_ROLE_KEY",...required]) {
    const previous = process.env[key];
    delete process.env[key];
    t.after(() => { if (previous===undefined) delete process.env[key]; else process.env[key]=previous; });
  }
  async function expectStatus(status: number, authorization?: string) {
    const response = await GET(request(authorization));
    assert.equal(response.status,status);
    assert.equal(response.headers.get("cache-control"),"private, no-store");
    assert.equal(await response.text(),"");

  }
  await expectStatus(401);
  process.env.SEARCH_SEMANTIC_ENABLED="true";
  await expectStatus(401,"Bearer "+fixtureSecret);
  process.env.CRON_SECRET=fixtureSecret;
  await expectStatus(401);
  await expectStatus(401,"Bearer synthetic-wrong-token");
  assert.deepEqual(calls,[]);
  process.env.NEXT_PUBLIC_SUPABASE_URL="https://db.example.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY="synthetic-service-role";
  process.env.SEARCH_SEMANTIC_ENABLED="false";
  await expectStatus(204,"Bearer "+fixtureSecret);
  assert.deepEqual(calls,["/rest/v1/workspace_guide_pages","/rest/v1/rpc/repair_guide_search_body"]);
  process.env.SEARCH_SEMANTIC_ENABLED="true";
  for (const missing of required) {
    for (const key of required) process.env[key]="fixture-value";
    delete process.env[missing];
    await expectStatus(503,"Bearer "+fixtureSecret);
  }
});
