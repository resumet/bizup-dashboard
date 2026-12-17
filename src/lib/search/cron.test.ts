import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "../../app/api/internal/search-index/route";

test("예약 색인 GET은 기능·인증·필수 설정 확인 전에 네트워크를 호출하지 않는다",async t => {
  const request = (authorization?: string) => new Request("https://fixture.invalid/api/internal/search-index", {
    headers: authorization === undefined ? {} : { authorization },
  });
  const http = t.mock.method(globalThis,"fetch",async () => { throw new Error("Unexpected network request"); });
  const fixtureSecret = "synthetic-cron-token";
  const required = ["SEARCH_EMBEDDING_API_KEY","SEARCH_EMBEDDING_PROJECT","SEARCH_EMBEDDING_WORKSPACE_ID"];
  for (const key of ["SEARCH_SEMANTIC_ENABLED","CRON_SECRET",...required]) {
    const previous = process.env[key];
    delete process.env[key];
    t.after(() => { if (previous===undefined) delete process.env[key]; else process.env[key]=previous; });
  }
  async function expectStatus(status: number, authorization?: string) {
    const response = await GET(request(authorization));
    assert.equal(response.status,status);
    assert.equal(response.headers.get("cache-control"),"private, no-store");
    assert.equal(await response.text(),"");
    assert.equal(http.mock.callCount(),0);
  }
  await expectStatus(204);
  process.env.SEARCH_SEMANTIC_ENABLED="true";
  await expectStatus(401,"Bearer "+fixtureSecret);
  process.env.CRON_SECRET=fixtureSecret;
  await expectStatus(401);
  await expectStatus(401,"Bearer synthetic-wrong-token");
  for (const missing of required) {
    for (const key of required) process.env[key]="fixture-value";
    delete process.env[missing];
    await expectStatus(503,"Bearer "+fixtureSecret);
  }
});
