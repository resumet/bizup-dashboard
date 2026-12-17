import assert from "node:assert/strict";
import Module, { createRequire } from "node:module";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config } from "../../proxy";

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
  const calls: Array<{p_user: string; p_workspace: string | null; p_query: string; p_types: string[] | null;
    p_limit: number; p_links: Array<{col: string; label: string; subject: string; cohort?: string | null}>}> = [];
  const admin = createClient("https://fixture.invalid", "fixture-key", { global: {
    fetch: async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      assert.equal(url.pathname, "/rest/v1/rpc/run_dashboard_search");
      assert.equal(url.search, "");
      const payload = JSON.parse(String(init?.body));
      assert.equal(payload.p_user, userId);
      assert.equal(payload.p_workspace, configured);
      calls.push(payload);
      return Response.json(!member ? {status:403} : !allowed ? {status:429} :
        {status:200, workspace_id:workspaceId, role:"operator", results:[]});
    },
  } });
  const load = createRequire(import.meta.url);
  // Replace only request-scoped environment boundaries in this isolated test process.
  const dependencies = {
    "../supabase/server": { createClient: async () => admin },
    "../supabase/admin": { createAdminClient: () => admin },
    "../supabase/auth": { getAuthenticatedUser: () => loggedIn ? { id: userId } : null },
    "../course-operations/server": { configuredCourseOperationsWorkspaceId: () => configured },
    "./questions": { searchQuestions: async () => [] },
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
});
