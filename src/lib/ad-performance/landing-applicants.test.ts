import assert from "node:assert/strict";
import test from "node:test";
import { loadAdLandingApplicants } from "./landing-applicants";

test("구글전용 명단을 별도로 가져오고 같은 비즈업 강의로 연결되는 별칭은 한 번만 읽는다", async () => {
  const baseId = "aaaaaaaa-1111-4111-8111-111111111111";
  const googleId = "bbbbbbbb-2222-4222-8222-222222222222";
  const base = `https://www.bizupclass.com/free-courses/${baseId}`;
  const google = `https://www.bizupclass.com/free-courses/${googleId}`;
  const reads: string[] = [];
  const request: typeof fetch = async (url, init) => {
    const path = new URL(String(url)).pathname;
    if (String(url) === "https://m.site.naver.com/test") return new Response(null, { status: 302, headers: { location: base + "?utm_source=google" } });
    if (path === "/api/login") return new Response(null, { headers: { "set-cookie": "AdminSession=test; HttpOnly" } });
    reads.push(path);
    if (new Headers(init?.headers).get("if-none-match") === '"unchanged"') return new Response(null, { status: 304 });
    return new Response(`{"data":[{"username":"${path}","appliedAt":"2026-12-01T01:00Z"}]}`, { headers: { etag: '"unchanged"' } });
  };
  const id = process.env.SYSTEMNOVA_ADMIN_ID, password = process.env.SYSTEMNOVA_ADMIN_PASSWORD;
  process.env.SYSTEMNOVA_ADMIN_ID = process.env.SYSTEMNOVA_ADMIN_PASSWORD = "test";
  try {
    const separate = await loadAdLandingApplicants(base, google, undefined, request);
    assert.equal(separate.base?.rows?.length, 1);
    assert.match(String(separate.googleRows[0]?.username), new RegExp(googleId));
    assert.equal(reads.length, 2);
    const cached = await loadAdLandingApplicants(base, "https://m.site.naver.com/test", separate.base?.version, request);
    assert.equal(cached.base?.rows, null);
    assert.deepEqual(cached.googleRows, []);
    assert.equal(reads.length, 3);
    const onlyGoogle = await loadAdLandingApplicants("", google, undefined, request);
    assert.equal(onlyGoogle.base, null);
    assert.equal(onlyGoogle.googleRows.length, 1);
    await assert.rejects(loadAdLandingApplicants(base, "https://example.test", undefined, request), /랜딩페이지/);
  } finally {
    if (id === undefined) delete process.env.SYSTEMNOVA_ADMIN_ID; else process.env.SYSTEMNOVA_ADMIN_ID = id;
    if (password === undefined) delete process.env.SYSTEMNOVA_ADMIN_PASSWORD; else process.env.SYSTEMNOVA_ADMIN_PASSWORD = password;
  }
});
